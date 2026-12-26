"""Git worktree delta collection and manifest tracking for gh_dev_fast."""
from __future__ import annotations

import base64
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

from gh_dev_fast_client import CONFLICT_MARKER_RE, GitHubAPIError, TEXT_EXTS

def _is_text_path(rel_path: str) -> bool:
    p = Path(rel_path)
    return p.suffix.lower() in TEXT_EXTS or "Dockerfile" in p.name


def _normalize_staged(rel_path: str, data: bytes) -> bytes:
    if _is_text_path(rel_path):
        if CONFLICT_MARKER_RE.search(data):
            raise GitHubAPIError(f"コンフリクトマーカーが残っています: {rel_path}")
        data = data.replace(b"\r\n", b"\n")
    return data


def _read_staged_many(worktree: Path, rel_paths: list[str]) -> dict[str, bytes | None]:
    """インデックス（git add -A のあと）から、送る中身をまとめて読む。インデックスに無いパスは None。

    作業ツリーのファイルではなくインデックスを読むのは、git がコミットする中身と同じものを送るため。
    作業ツリーをそのまま読むと、core.autocrlf で CRLF になったテキストを、CRLF のまま送ってしまう。
    `:<path>` は、どのフォルダーで実行しても、リポジトリの根から数える。
    """
    if not rel_paths:
        return {}
    for rel in rel_paths:
        if "\n" in rel:
            raise GitHubAPIError(f"改行を含むパスは送れません: {rel!r}")
    proc = subprocess.run(
        ["git", "-C", str(worktree), "cat-file", "--batch"],
        input="".join(f":{rel}\n" for rel in rel_paths).encode("utf-8"),
        capture_output=True,
        timeout=120,
        check=True,
    )
    out = proc.stdout
    pos = 0
    result: dict[str, bytes | None] = {}
    for rel in rel_paths:
        end = out.find(b"\n", pos)
        if end < 0:
            raise GitHubAPIError(f"git cat-file の出力を読めません: {rel}")
        header = out[pos:end].decode("utf-8", "replace")
        pos = end + 1
        # 見つかれば「<oid> <種類> <大きさ>」、無ければ「<名前> missing」。
        parts = header.rsplit(" ", 2)
        if len(parts) != 3 or not parts[2].isdigit():
            result[rel] = None
            continue
        size = int(parts[2])
        result[rel] = _normalize_staged(rel, out[pos:pos + size]) if parts[1] == "blob" else None
        pos += size + 1
    return result


def _read_staged(worktree: Path, rel_path: str) -> bytes | None:
    return _read_staged_many(worktree, [rel_path])[rel_path]


def _file_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _manifest_path(worktree: Path, branch: str) -> Path | None:
    proc = subprocess.run(
        ["git", "-C", str(worktree), "rev-parse", "--absolute-git-dir"],
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        return None
    git_dir = Path(proc.stdout.strip())
    # 作業ツリー別のフォルダー（--absolute-git-dir）に置く。同じクローンの別の作業ツリーの記録を、
    # 検査を通す根拠にも、差分の計算にも使わないため。名前のハッシュは、feat/x と feat_x を分ける。
    safe_branch = re.sub(r"[^A-Za-z0-9._-]", "_", branch)
    digest = hashlib.sha256(branch.encode("utf-8")).hexdigest()[:12]
    return git_dir / "gh-dev-fast" / f"{safe_branch}-{digest}.json"


def _load_manifest_record(path: Path | None, expected_oid: str) -> dict | None:
    """リモートの先頭 expected_oid を指す記録を返す。無い・壊れている・別の先頭を指すなら None。"""
    if path is None or not path.is_file():
        return None
    try:
        obj = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None
    if not isinstance(obj, dict) or obj.get("head_oid") != expected_oid or not isinstance(obj.get("files"), dict):
        return None
    return obj


def _load_manifest(path: Path | None, expected_oid: str) -> tuple[dict[str, str], set[str]] | None:
    obj = _load_manifest_record(path, expected_oid)
    if obj is None:
        return None
    files = {str(k): str(v) for k, v in obj["files"].items()}
    dels = {str(x) for x in (obj.get("deletions") or [])}
    return files, dels


def _save_manifest(
    path: Path | None,
    head_oid: str,
    files: dict[str, str],
    deletions: set[str],
    *,
    local_head: str,
    checked: bool,
) -> None:
    """push した中身を記録する。

    local_head は push したときの作業ツリーの HEAD、checked はその push が
    ensure_worktree_matches_remote を通ったか（--allow-stale-base で飛ばしたなら False）。
    """
    if path is None:
        return
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps(
                {
                    "head_oid": head_oid,
                    "files": files,
                    "deletions": sorted(deletions),
                    "local_head": local_head,
                    "checked": checked,
                },
                separators=(",", ":"),
            ),
            encoding="utf-8",
        )
    except Exception as exc:
        # push そのものは済んでいる。記録が無いと、次の push は差分で送れず、検査で断られることがある。
        print(f"WARNING: push の記録を保存できませんでした（{path}）: {exc}", file=sys.stderr)


def _local_head_oid(worktree: Path) -> str:
    proc = subprocess.run(
        ["git", "-C", str(worktree), "rev-parse", "HEAD"],
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )
    oid = proc.stdout.strip()
    if proc.returncode != 0 or not oid:
        raise GitHubAPIError(f"作業ツリーの HEAD を取得できません: {worktree}")
    return oid


def ensure_worktree_matches_remote(
    worktree: Path,
    *,
    local_head: str,
    branch: str,
    base: str,
    base_oid: str,
    remote_head_oid: str | None,
) -> None:
    """push-pr はファイルを丸ごと置き換えるので、手元が古いと、リモートの変更を黙って巻き戻す。

    送ってよいのは、次のどれかのときだけ。
    - 新しいブランチ：作業ツリーの HEAD が、リモートのベースの先頭と同じ。
    - 既存のブランチ：作業ツリーの HEAD が、リモートのブランチの先頭と同じ。
    - 既存のブランチ：この作業ツリーの前回の push の記録が、リモートのブランチの今の先頭を指し、
      その push がこの検査を通っていて、HEAD がそのときから動いていない。
    """
    if remote_head_oid is None:
        if local_head != base_oid:
            raise GitHubAPIError(
                f"作業ツリーの HEAD ({local_head[:7]}) が、リモートの {base} の先頭 ({base_oid[:7]}) と違います。"
                "このまま送ると、そのあいだに入った変更を巻き戻すおそれがあります。"
                "作業ツリーを最新のベースに合わせてから、やり直してください。"
            )
        return
    if local_head == remote_head_oid:
        return
    record = _load_manifest_record(_manifest_path(worktree, branch), remote_head_oid)
    if record is not None and record.get("checked") is True and record.get("local_head") == local_head:
        return
    raise GitHubAPIError(
        f"作業ツリーの HEAD ({local_head[:7]}) が、リモートの {branch} の先頭 ({remote_head_oid[:7]}) と違い、"
        "この作業ツリーから検査を通って push した記録も、いまの HEAD と先頭に合いません。"
        "考えられる原因：ほかの人や別の作業ツリーがブランチを進めた、HEAD を動かした、"
        "記録を失った、前回 --allow-stale-base で送った。"
        "変更を退避して作業ツリーをリモートのブランチに合わせ、変更を戻してから、やり直してください。"
    )


def collect_worktree_changes(
    worktree: Path,
    *,
    remote_head_oid: str | None = None,
    branch: str = "",
) -> tuple[list[dict[str, str]], list[dict[str, str]], dict[str, str], set[str], bool]:
    """Collect additions/deletions for createCommitOnBranch.

    Returns (additions, deletions, current_hashes, head_deletions, used_delta_cache).
    When `remote_head_oid` matches our local last-pushed manifest for `branch`,
    only files whose content actually changed since `remote_head_oid` are uploaded.
    """
    subprocess.run(
        ["git", "-C", str(worktree), "add", "-A"],
        capture_output=True,
        text=True,
        timeout=30,
        check=True,
    )
    diff = subprocess.run(
        ["git", "-c", "core.quotepath=false", "-C", str(worktree), "diff", "--cached", "--name-status", "-z", "HEAD"],
        capture_output=True,
        timeout=30,
        check=True,
    )
    current_files: dict[str, bytes] = {}
    current_hashes: dict[str, str] = {}
    head_deletions: set[str] = set()

    tokens = [t.decode("utf-8") for t in diff.stdout.split(b"\x00") if t]
    changed: list[str] = []
    i = 0
    while i < len(tokens):
        st = tokens[i]
        if (st.startswith("R") or st.startswith("C")) and i + 2 < len(tokens):
            old_rel, new_rel = tokens[i + 1], tokens[i + 2]
            if st.startswith("R"):
                head_deletions.add(old_rel)
            changed.append(new_rel)
            i += 3
        elif st == "D" and i + 1 < len(tokens):
            head_deletions.add(tokens[i + 1])
            i += 2
        elif i + 1 < len(tokens):
            changed.append(tokens[i + 1])
            i += 2
        else:
            break

    for rel, raw in _read_staged_many(worktree, changed).items():
        if raw is None:
            raise GitHubAPIError(f"インデックスから中身を読めません（サブモジュールなどは送れません）: {rel}")
        current_files[rel] = raw
        current_hashes[rel] = _file_sha256(raw)

    if not current_files and not head_deletions:
        raise GitHubAPIError(f"コミット対象の変更がありません: {worktree}")

    prev_manifest = _load_manifest(_manifest_path(worktree, branch), remote_head_oid) if (remote_head_oid and branch) else None
    used_delta = prev_manifest is not None

    additions: list[dict[str, str]] = []
    deletions: list[dict[str, str]] = []

    if prev_manifest is not None:
        prev_hashes, prev_deletions = prev_manifest
        # True delta vs the exact remote head commit!
        for rel, raw in sorted(current_files.items()):
            if prev_hashes.get(rel) != current_hashes[rel]:
                additions.append({"path": rel, "contents": base64.b64encode(raw).decode("ascii")})
        for prev_rel in sorted(prev_hashes):
            if prev_rel not in current_hashes:
                if prev_rel in head_deletions:
                    if prev_rel not in prev_deletions:
                        deletions.append({"path": prev_rel})
                else:
                    raw = _read_staged(worktree, prev_rel)
                    if raw is not None:
                        additions.append({"path": prev_rel, "contents": base64.b64encode(raw).decode("ascii")})
                    elif prev_rel not in prev_deletions:
                        deletions.append({"path": prev_rel})
        for del_rel in sorted(head_deletions):
            if del_rel not in prev_deletions and not any(d["path"] == del_rel for d in deletions):
                deletions.append({"path": del_rel})
        for restored_rel in sorted(prev_deletions - head_deletions):
            if restored_rel not in current_hashes and not any(a["path"] == restored_rel for a in additions):
                raw = _read_staged(worktree, restored_rel)
                if raw is not None:
                    additions.append({"path": restored_rel, "contents": base64.b64encode(raw).decode("ascii")})
    else:
        for rel, raw in sorted(current_files.items()):
            additions.append({"path": rel, "contents": base64.b64encode(raw).decode("ascii")})
        for del_rel in sorted(head_deletions):
            deletions.append({"path": del_rel})

    if not additions and not deletions:
        raise GitHubAPIError(f"リモート {branch} ({remote_head_oid[:7] if remote_head_oid else '?'}) から差分がありません")

    return additions, deletions, current_hashes, head_deletions, used_delta
