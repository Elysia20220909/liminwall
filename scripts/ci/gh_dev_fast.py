#!/usr/bin/env python3
"""GitHub GraphQL/REST API を直接使って PR 作成・署名付き差分 push・トリアージ・
失敗ジョブログ抽出・失敗ジョブ再実行を高速化する開発用 CLI。

特徴:
- Python 3 標準ライブラリのみ（外部パッケージ依存ゼロ）
- 永続 TLS (HTTP/1.1 Keep-Alive) 接続 + 単一 GraphQL クエリで通信往復を最小化
- 既存ブランチへの再 push 時は直前コミットのマニフェストと照合し、差分ファイルのみを
  `createCommitOnBranch`（GitHub Verified 署名）でアップロード
- 認証トークンは `GH_TOKEN` / `GITHUB_TOKEN` または `gh auth token` からメモリ上のみで取得し、
  ファイル・標準出力・例外メッセージ・リダイレクト先外部ホストへ一切送出しない

使い方:
  python3 scripts/ci/gh_dev_fast.py status
  python3 scripts/ci/gh_dev_fast.py triage 322
  python3 scripts/ci/gh_dev_fast.py push-pr --worktree <dir> --branch <name> --message <msg> --title <t> --body <b> --draft
  python3 scripts/ci/gh_dev_fast.py push-batch --manifest <path.json>
  python3 scripts/ci/gh_dev_fast.py rerun-failed 322

push-pr の前提と限界:
- 変更したファイルは、作業ツリーの中身で丸ごと置き換える（git のようなマージはしない）。
  手元が古いと、リモートの変更を黙って巻き戻すので、次のどれかのときだけ送る。
    - 新しいブランチ：作業ツリーの HEAD が、リモートのベースの先頭と同じ。
    - 既存のブランチ：作業ツリーの HEAD が、リモートのブランチの先頭と同じ。
    - 既存のブランチ：この作業ツリーの前回の push の記録が、リモートのブランチの今の先頭を
      指していて、その push が上の検査を通っていて、HEAD がそのときから動いていない。
  断られたら、変更を退避して作業ツリーをリモートに合わせ、変更を戻してからやり直す
  （例：git stash → git fetch → git switch --detach origin/<ブランチ> → git stash pop。
  新しいブランチなら、合わせる先は origin/<ベース>）。戻すときに競合したら、手で解く。
- `--allow-stale-base` は、検査に落ちても送る。巻き戻しが起きないと分かっているときだけ使う。
  検査に落ちたのを指定で通した push の記録は、あとの push を通す根拠にならない
  （次も指定が要る）。
- 送る中身は、`git add -A` のあとのインデックスから読む（git がコミットする中身と同じ。
  改行の変換や .gitattributes を通したあとのもの）。パスはリポジトリの根から数えるので、
  `--worktree` に下のフォルダーを渡しても同じ。一覧にある拡張子のテキストは、さらに
  CRLF を LF にそろえる。
- `--base` のブランチがリモートに無ければ断る（既定のブランチへは切り替えない）。
- 検査が見るのは HEAD だけ。`git reset --soft` などで HEAD だけを動かすと、検査は通っても
  古い中身を送る。
- 記録は作業ツリーごとに持つ（git の作業ツリー別のフォルダーの gh-dev-fast/）。記録を
  失うと、HEAD がリモートのブランチの先頭と同じでない限り断る。
- 作業ツリーで `git add -A` を実行する（.gitignore に無い未追跡のファイルも送る対象になる）。
- コミットの署名は GitHub の側の鍵で付く（Verified）。手元の GPG 鍵の署名ではない。
- 新しいファイルに実行ビットは付けられず、リンクをリンクとして送ることもできない
  （リンクは、先のパスを書いた通常のファイルになる）。どちらかが要る変更は、git で push する。
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
import sys
import time

_SCRIPT_DIR = str(Path(__file__).resolve().parent)
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from gh_dev_fast_client import (  # noqa: E402
    ANSI_RE,
    API_HOST,
    CONFLICT_MARKER_RE,
    CREATE_COMMIT_MUTATION,
    CREATE_PR_MUTATION,
    FAILURE_LINE_RE,
    JOB_URL_RE,
    PREFLIGHT_QUERY,
    STATUS_QUERY,
    TEXT_EXTS,
    TRIAGE_QUERY,
    TS_PREFIX_RE,
    USER_AGENT,
    GitHubAPIError,
    GitHubClient,
    _redact,
    detect_repo,
    duration_sec,
    extract_log_excerpt,
    parse_repo,
    resolve_token,
    summarize_checks,
)
from gh_dev_fast_worktree import (  # noqa: E402
    _file_sha256,
    _is_text_path,
    _load_manifest,
    _load_manifest_record,
    _local_head_oid,
    _manifest_path,
    _normalize_staged,
    _read_staged,
    _read_staged_many,
    _save_manifest,
    collect_worktree_changes,
    ensure_worktree_matches_remote,
)

def cmd_status(client: GitHubClient, owner: str, repo: str, limit: int = 20) -> dict:
    t0 = time.perf_counter()
    data = client.graphql(STATUS_QUERY, {"owner": owner, "repo": repo, "limit": limit})
    nodes = (((data.get("repository") or {}).get("pullRequests") or {}).get("nodes")) or []
    prs = []
    for pr in nodes:
        commits = ((pr.get("commits") or {}).get("nodes")) or []
        commit = (commits[-1].get("commit") if commits else {}) or {}
        rollup = commit.get("statusCheckRollup") or {}
        ctxs = ((rollup.get("contexts") or {}).get("nodes")) or []
        checks = summarize_checks(ctxs)
        threads = ((pr.get("reviewThreads") or {}).get("nodes")) or []
        unresolved = sum(1 for th in threads if not th.get("isResolved"))
        sig = commit.get("signature") or {}
        prs.append({
            "number": pr["number"],
            "title": pr["title"],
            "url": pr["url"],
            "draft": bool(pr.get("isDraft")),
            "head_branch": pr["headRefName"],
            "base_branch": pr["baseRefName"],
            "merge_state": pr.get("mergeStateStatus", ""),
            "review_decision": pr.get("reviewDecision") or "",
            "head_oid": (commit.get("oid") or "")[:7],
            "verified": bool(sig.get("isValid")),
            "unresolved_threads": unresolved,
            "checks": {k: checks[k] for k in ("passed", "failed", "pending", "neutral")},
        })
    return {
        "repo": f"{owner}/{repo}",
        "elapsed_ms": int(round((time.perf_counter() - t0) * 1000)),
        "api_requests": client.request_count,
        "pull_requests": prs,
    }


def cmd_triage(
    client: GitHubClient,
    owner: str,
    repo: str,
    number: int,
    *,
    fetch_logs: bool = True,
    max_log_workers: int = 4,
) -> dict:
    t0 = time.perf_counter()
    data = client.graphql(TRIAGE_QUERY, {"owner": owner, "repo": repo, "number": number})
    pr = (data.get("repository") or {}).get("pullRequest")
    if not pr:
        raise GitHubAPIError(f"PR #{number} が見つかりません ({owner}/{repo})")

    commits = ((pr.get("commits") or {}).get("nodes")) or []
    commit = (commits[-1].get("commit") if commits else {}) or {}
    rollup = commit.get("statusCheckRollup") or {}
    ctxs = ((rollup.get("contexts") or {}).get("nodes")) or []
    checks = summarize_checks(ctxs)

    threads_raw = ((pr.get("reviewThreads") or {}).get("nodes")) or []
    unresolved = []
    for th in threads_raw:
        if th.get("isResolved"):
            continue
        comments = ((th.get("comments") or {}).get("nodes")) or []
        first = comments[0] if comments else {}
        body = (first.get("body") or "").strip()
        headline = body.splitlines()[0] if body else ""
        unresolved.append({
            "path": th.get("path") or "",
            "line": th.get("line"),
            "outdated": bool(th.get("isOutdated")),
            "author": ((first.get("author") or {}).get("login")) or "",
            "headline": headline,
            "url": first.get("url") or "",
        })

    failed_logs: list[dict] = []
    if fetch_logs:
        failed_jobs = [
            it for it in checks["items"]
            if it["state"] not in ("SUCCESS", "SKIPPED", "PENDING", "NEUTRAL") and it["job_id"]
        ]
        if failed_jobs:
            with ThreadPoolExecutor(max_workers=min(max_log_workers, len(failed_jobs))) as pool:
                futs = {
                    pool.submit(client.fetch_job_log, owner, repo, int(job["job_id"])): job
                    for job in failed_jobs
                }
                for fut in as_completed(futs):
                    job = futs[fut]
                    try:
                        raw = fut.result()
                        failed_logs.append({
                            "name": job["name"],
                            "job_id": job["job_id"],
                            "run_id": job["run_id"],
                            "excerpt": extract_log_excerpt(raw),
                        })
                    except Exception as exc:
                        failed_logs.append({
                            "name": job["name"],
                            "job_id": job["job_id"],
                            "run_id": job["run_id"],
                            "error": str(exc),
                        })

    sig = commit.get("signature") or {}
    return {
        "repo": f"{owner}/{repo}",
        "number": pr["number"],
        "title": pr["title"],
        "url": pr["url"],
        "state": pr["state"],
        "draft": bool(pr.get("isDraft")),
        "head_branch": pr["headRefName"],
        "base_branch": pr["baseRefName"],
        "merge_state": pr.get("mergeStateStatus", ""),
        "head_oid": commit.get("oid") or "",
        "signature_valid": bool(sig.get("isValid")),
        "signature_state": sig.get("state") or "",
        "checks": checks,
        "unresolved_threads": unresolved,
        "failed_logs": failed_logs,
        "elapsed_ms": int(round((time.perf_counter() - t0) * 1000)),
        "api_requests": client.request_count,
    }


def cmd_push_pr(
    client: GitHubClient,
    owner: str,
    repo: str,
    *,
    worktree: Path,
    branch: str,
    message: str,
    base: str = "main",
    title: str = "",
    body: str = "",
    draft: bool = True,
    allow_stale_base: bool = False,
) -> dict:
    t0 = time.perf_counter()
    pre = client.graphql(
        PREFLIGHT_QUERY,
        {
            "owner": owner,
            "repo": repo,
            "baseRef": f"refs/heads/{base}",
            "headRef": f"refs/heads/{branch}",
            "headName": branch,
        },
    )
    repo_obj = pre.get("repository") or {}
    repo_id = repo_obj.get("id")
    if not repo_id:
        raise GitHubAPIError(f"リポジトリが見つかりません: {owner}/{repo}")

    # 無いベースを既定のブランチに読み替えない。読み替えると、ブランチは既定のブランチから作るのに、
    # PR は無いベースへ向けて作ろうとして失敗し、ブランチとコミットだけが残る。
    base_oid = ((repo_obj.get("baseRefObj") or {}).get("target") or {}).get("oid")
    if not base_oid:
        raise GitHubAPIError(f"ベースブランチ {base} がリモートにありません")

    head_oid = ((repo_obj.get("headRefObj") or {}).get("target") or {}).get("oid")
    branch_created = not head_oid

    local_head = _local_head_oid(worktree)
    checked = True
    try:
        ensure_worktree_matches_remote(
            worktree,
            local_head=local_head,
            branch=branch,
            base=base,
            base_oid=base_oid,
            remote_head_oid=None if branch_created else head_oid,
        )
    except GitHubAPIError:
        if not allow_stale_base:
            raise
        # 検査を飛ばした push の記録は、あとの push を通す根拠にしない。
        checked = False

    # 中身を先に集める。ここで止まったら（競合の印など）、リモートに空のブランチを残さない。
    additions, deletions, current_hashes, head_deletions, used_delta = collect_worktree_changes(
        worktree,
        remote_head_oid=None if branch_created else head_oid,
        branch=branch,
    )

    if branch_created:
        client.rest_json(
            "POST",
            f"/repos/{owner}/{repo}/git/refs",
            {"ref": f"refs/heads/{branch}", "sha": base_oid},
        )
        head_oid = base_oid

    file_changes: dict = {}
    if additions:
        file_changes["additions"] = additions
    if deletions:
        file_changes["deletions"] = deletions

    commit_resp = client.graphql(
        CREATE_COMMIT_MUTATION,
        {
            "input": {
                "branch": {"repositoryNameWithOwner": f"{owner}/{repo}", "branchName": branch},
                "expectedHeadOid": head_oid,
                "message": {"headline": message},
                "fileChanges": file_changes,
            }
        },
    )
    commit_obj = ((commit_resp.get("createCommitOnBranch") or {}).get("commit")) or {}
    new_oid = commit_obj.get("oid") or ""
    sig = commit_obj.get("signature") or {}
    if not new_oid or not sig.get("isValid"):
        raise GitHubAPIError(f"GitHub 署名検証が有効ではありません: oid={new_oid} sig={sig}")

    _save_manifest(
        _manifest_path(worktree, branch),
        new_oid,
        current_hashes,
        head_deletions,
        local_head=local_head,
        checked=checked,
    )

    existing_prs = ((repo_obj.get("pullRequests") or {}).get("nodes")) or []
    pr_created = False
    if existing_prs:
        pr_info = existing_prs[0]
    else:
        pr_title = title or message
        pr_resp = client.graphql(
            CREATE_PR_MUTATION,
            {
                "input": {
                    "repositoryId": repo_id,
                    "baseRefName": base,
                    "headRefName": branch,
                    "title": pr_title,
                    "body": body,
                    "draft": draft,
                }
            },
        )
        pr_info = ((pr_resp.get("createPullRequest") or {}).get("pullRequest")) or {}
        pr_created = True

    return {
        "repo": f"{owner}/{repo}",
        "branch": branch,
        "commit_oid": new_oid,
        "verified": bool(sig.get("isValid")),
        "signature_state": sig.get("state") or "",
        "branch_created": branch_created,
        "pr_created": pr_created,
        "pr_number": pr_info.get("number"),
        "pr_url": pr_info.get("url") or "",
        "draft": bool(pr_info.get("isDraft")),
        "additions": len(additions),
        "deletions": len(deletions),
        "used_delta_cache": used_delta,
        "elapsed_ms": int(round((time.perf_counter() - t0) * 1000)),
        "api_requests": client.request_count,
    }


def cmd_rerun_failed(client: GitHubClient, owner: str, repo: str, number: int) -> dict:
    t0 = time.perf_counter()
    tri = cmd_triage(client, owner, repo, number, fetch_logs=False)
    run_ids = sorted({
        int(it["run_id"])
        for it in tri["checks"]["items"]
        if it["state"] not in ("SUCCESS", "SKIPPED", "PENDING", "NEUTRAL") and it["run_id"]
    })
    rerun: list[dict] = []
    if run_ids:
        with ThreadPoolExecutor(max_workers=min(4, len(run_ids))) as pool:
            futs = {
                pool.submit(
                    client.rest_json,
                    "POST",
                    f"/repos/{owner}/{repo}/actions/runs/{rid}/rerun-failed-jobs",
                ): rid
                for rid in run_ids
            }
            for fut in as_completed(futs):
                rid = futs[fut]
                status, _ = fut.result()
                rerun.append({"run_id": rid, "http_status": status})
    return {
        "repo": f"{owner}/{repo}",
        "number": number,
        "rerun_runs": sorted(rerun, key=lambda x: x["run_id"]),
        "elapsed_ms": int(round((time.perf_counter() - t0) * 1000)),
        "api_requests": client.request_count,
    }


def cmd_push_batch(client: GitHubClient, owner: str, repo: str, tasks: list[dict], max_workers: int = 4) -> dict:
    t0 = time.perf_counter()
    results: list[dict] = []
    errors: list[dict] = []

    def _run_one(item: dict) -> dict:
        body = item.get("body", "")
        if not body and item.get("body_file"):
            body = Path(item["body_file"]).read_text(encoding="utf-8")
        return cmd_push_pr(
            client,
            owner,
            repo,
            worktree=Path(item["worktree"]),
            branch=item["branch"],
            message=item["message"],
            base=item.get("base", "main"),
            title=item.get("title", ""),
            body=body,
            draft=bool(item.get("draft", True)),
            allow_stale_base=item.get("allow_stale_base") is True,
        )

    with ThreadPoolExecutor(max_workers=min(max_workers, max(1, len(tasks)))) as pool:
        futs = {pool.submit(_run_one, item): item for item in tasks}
        for fut in as_completed(futs):
            item = futs[fut]
            try:
                results.append(fut.result())
            except Exception as exc:
                errors.append({"branch": item.get("branch", ""), "error": str(exc)})

    return {
        "repo": f"{owner}/{repo}",
        "succeeded": results,
        "failed": errors,
        "elapsed_ms": int(round((time.perf_counter() - t0) * 1000)),
        "api_requests": client.request_count,
    }


def _print_status_human(res: dict) -> None:
    print(f"[{res['repo']}] Open PRs: {len(res['pull_requests'])} ({res['elapsed_ms']}ms, {res['api_requests']} API req)")
    for pr in res["pull_requests"]:
        c = pr["checks"]
        tag = "DRAFT" if pr["draft"] else "READY"
        sig = "VERIFIED" if pr["verified"] else "UNVERIFIED"
        print(
            f"  #{pr['number']:<4} [{tag}] {pr['merge_state']:<8} "
            f"ok={c['passed']} fail={c['failed']} pend={c['pending']} "
            f"threads={pr['unresolved_threads']} {sig} {pr['head_oid']} | {pr['title']}"
        )


def _print_triage_human(res: dict) -> None:
    sig = "VERIFIED" if res["signature_valid"] else f"INVALID({res['signature_state']})"
    print(
        f"PR #{res['number']} [{res['state']}{' DRAFT' if res['draft'] else ''}] "
        f"{res['merge_state']} | head={res['head_oid'][:7]} ({sig}) | "
        f"{res['elapsed_ms']}ms ({res['api_requests']} API req)"
    )
    print(f"URL: {res['url']}")
    print("Checks:")
    for it in res["checks"]["items"]:
        dur = f"{it['duration_sec']}s" if it["duration_sec"] is not None else "-"
        print(f"  - {it['state']:<10} {dur:>5} | {it['name']}")
    if res["unresolved_threads"]:
        print(f"Unresolved review threads ({len(res['unresolved_threads'])}):")
        for th in res["unresolved_threads"]:
            loc = f"{th['path']}:{th['line']}" if th["line"] else th["path"]
            print(f"  - [{th['author']}] {loc} | {th['headline']}")
    if res["failed_logs"]:
        print("Failed job excerpts:")
        for fl in res["failed_logs"]:
            print(f"  === {fl['name']} (job {fl['job_id']}) ===")
            if fl.get("error"):
                print(f"    ERROR: {fl['error']}")
            else:
                for ln in fl["excerpt"]:
                    print(f"    {ln}")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="GitHub GraphQL/REST API を使った高速開発ワークフロー CLI")
    p.add_argument("--repo", help="対象リポジトリ (owner/repo)。省略時は remote.origin.url から自動判定")
    p.add_argument("--json", action="store_true", help="JSON 形式で出力")
    sub = p.add_subparsers(dest="cmd", required=True)

    ps = sub.add_parser("status", help="全オープン PR の状態・チェック・未解決レビューを GraphQL 1 回で取得")
    ps.add_argument("--limit", type=int, default=20)

    pt = sub.add_parser("triage", help="単一 PR の状態・全チェック・未解決指摘・失敗ログを一括取得")
    pt.add_argument("number", type=int)
    pt.add_argument("--no-logs", action="store_true", help="失敗ジョブのログ取得を省略")

    pp = sub.add_parser("push-pr", help="署名付き差分コミットを GraphQL で push し、未作成なら PR を作成")
    pp.add_argument("--worktree", required=True)
    pp.add_argument("--branch", required=True)
    pp.add_argument("--message", required=True)
    pp.add_argument("--base", default="main")
    pp.add_argument("--title", default="")
    pp.add_argument("--body", default="")
    pp.add_argument("--body-file", default="")
    pp.add_argument("--draft", action="store_true", default=False)
    pp.add_argument(
        "--allow-stale-base",
        action="store_true",
        default=False,
        help="作業ツリーの HEAD がリモートと違っても送る（リモートの変更を巻き戻すおそれがある）",
    )

    pb = sub.add_parser("push-batch", help="複数ブランチ・PR を並列に署名付き push")
    pb.add_argument("--manifest", required=True, help="タスク配列の JSON ファイル")
    pb.add_argument("--workers", type=int, default=4)

    pr = sub.add_parser("rerun-failed", help="失敗した Actions ワークフローだけ rerun-failed-jobs で再実行")
    pr.add_argument("number", type=int)
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    worktree_cwd = Path(args.worktree) if getattr(args, "worktree", None) else None
    try:
        owner, repo = parse_repo(args.repo, cwd=worktree_cwd)
        token = resolve_token()
        client = GitHubClient(token)
        try:
            if args.cmd == "status":
                res = cmd_status(client, owner, repo, limit=args.limit)
                if args.json:
                    print(json.dumps(res, ensure_ascii=False, indent=2))
                else:
                    _print_status_human(res)
            elif args.cmd == "triage":
                res = cmd_triage(client, owner, repo, args.number, fetch_logs=not args.no_logs)
                if args.json:
                    print(json.dumps(res, ensure_ascii=False, indent=2))
                else:
                    _print_triage_human(res)
            elif args.cmd == "push-pr":
                body = args.body
                if not body and args.body_file:
                    body = Path(args.body_file).read_text(encoding="utf-8")
                res = cmd_push_pr(
                    client,
                    owner,
                    repo,
                    worktree=Path(args.worktree),
                    branch=args.branch,
                    message=args.message,
                    base=args.base,
                    title=args.title,
                    body=body,
                    draft=args.draft,
                    allow_stale_base=args.allow_stale_base,
                )
                if args.json:
                    print(json.dumps(res, ensure_ascii=False, indent=2))
                else:
                    delta_tag = "delta" if res["used_delta_cache"] else "full"
                    print(
                        f"PUSHED | {res['branch']} | {res['commit_oid'][:7]} | "
                        f"verified={res['verified']} state={res['signature_state']} | "
                        f"adds={res['additions']} dels={res['deletions']} ({delta_tag}) | "
                        f"{res['elapsed_ms']}ms ({res['api_requests']} API req)"
                    )
                    print(f"PR={res['pr_url']} (created={res['pr_created']} draft={res['draft']})")
            elif args.cmd == "push-batch":
                tasks = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
                res = cmd_push_batch(client, owner, repo, tasks, max_workers=args.workers)
                print(json.dumps(res, ensure_ascii=False, indent=2))
                return 1 if res["failed"] else 0
            elif args.cmd == "rerun-failed":
                res = cmd_rerun_failed(client, owner, repo, args.number)
                print(json.dumps(res, ensure_ascii=False, indent=2))
        finally:
            client.close()
    except GitHubAPIError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
