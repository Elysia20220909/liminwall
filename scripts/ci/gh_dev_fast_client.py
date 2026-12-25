"""GitHub GraphQL/REST API client and log/check summary helpers for gh_dev_fast."""
from __future__ import annotations

from datetime import datetime
import http.client
import json
import os
import re
import ssl
import subprocess
import threading
import urllib.parse

API_HOST = "api.github.com"
USER_AGENT = "liminwall-gh-dev-fast/1.0"
TEXT_EXTS = {
    ".go", ".ts", ".tsx", ".mjs", ".cjs", ".js", ".json", ".md",
    ".yml", ".yaml", ".sh", ".py", ".sql", ".css", ".txt", ".ps1",
}
ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
TS_PREFIX_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\s+")
CONFLICT_MARKER_RE = re.compile(rb"(?m)^<<<<<<< ")
JOB_URL_RE = re.compile(r"/actions/runs/(\d+)/job/(\d+)")
FAILURE_LINE_RE = re.compile(
    r"(^--- FAIL:|^\s*FAIL\b|^Error:|error\[|Process completed with exit code [1-9]|"
    r"AssertionError|Traceback \(most recent call last\)|panic:|✖|not ok \d+|テストが失敗したパッケージ:)",
    re.IGNORECASE,
)

STATUS_QUERY = """
query($owner: String!, $repo: String!, $limit: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequests(states: OPEN, first: $limit, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        number
        title
        url
        isDraft
        headRefName
        baseRefName
        mergeStateStatus
        reviewDecision
        updatedAt
        reviewThreads(first: 50) {
          nodes { isResolved }
        }
        commits(last: 1) {
          nodes {
            commit {
              oid
              signature { isValid state }
              statusCheckRollup {
                state
                contexts(first: 50) {
                  nodes {
                    __typename
                    ... on CheckRun { name status conclusion startedAt completedAt detailsUrl }
                    ... on StatusContext { context state targetUrl }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}
"""

TRIAGE_QUERY = """
query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      number
      title
      url
      state
      isDraft
      headRefName
      baseRefName
      mergeStateStatus
      reviewDecision
      commits(last: 1) {
        nodes {
          commit {
            oid
            messageHeadline
            signature { isValid state }
            statusCheckRollup {
              state
              contexts(first: 100) {
                nodes {
                  __typename
                  ... on CheckRun { name status conclusion startedAt completedAt detailsUrl }
                  ... on StatusContext { context state targetUrl }
                }
              }
            }
          }
        }
      }
      reviewThreads(first: 100) {
        nodes {
          isResolved
          isOutdated
          path
          line
          comments(first: 5) {
            nodes {
              author { login }
              body
              url
            }
          }
        }
      }
    }
  }
}
"""

PREFLIGHT_QUERY = """
query($owner: String!, $repo: String!, $baseRef: String!, $headRef: String!, $headName: String!) {
  repository(owner: $owner, name: $repo) {
    id
    defaultBranchRef { name target { oid } }
    baseRefObj: ref(qualifiedName: $baseRef) { target { oid } }
    headRefObj: ref(qualifiedName: $headRef) { target { oid } }
    pullRequests(headRefName: $headName, states: OPEN, first: 1) {
      nodes { number url isDraft baseRefName }
    }
  }
}
"""

CREATE_COMMIT_MUTATION = """
mutation($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) {
    commit {
      oid
      signature { isValid state }
    }
  }
}
"""

CREATE_PR_MUTATION = """
mutation($input: CreatePullRequestInput!) {
  createPullRequest(input: $input) {
    pullRequest { number url isDraft }
  }
}
"""


class GitHubAPIError(RuntimeError):
    """Sanitized GitHub API failure (never carries raw auth tokens)."""


def _redact(text: str, token: str) -> str:
    if token and token in text:
        return text.replace(token, "[REDACTED]")
    return text


def resolve_token() -> str:
    for env_key in ("GH_TOKEN", "GITHUB_TOKEN", "GITHUB_API_KEY"):
        val = os.environ.get(env_key, "").strip()
        if val:
            return val
    proc = subprocess.run(
        ["gh", "auth", "token"],
        capture_output=True,
        text=True,
        timeout=15,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        raise GitHubAPIError("GitHub API キー/トークンを取得できませんでした（GH_TOKEN / GITHUB_TOKEN 設定または gh auth login を確認してください）")
    return proc.stdout.strip()


def detect_repo(cwd: Path | None = None) -> tuple[str, str]:
    proc = subprocess.run(
        ["git", "config", "--get", "remote.origin.url"],
        cwd=str(cwd) if cwd else None,
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )
    raw = proc.stdout.strip()
    m = re.search(r"github\.com[:/]([^/]+)/([^/\s]+?)(?:\.git)?$", raw)
    if not m:
        raise GitHubAPIError("remote.origin.url から owner/repo を特定できません。--repo owner/name を指定してください")
    return m.group(1), m.group(2)


def parse_repo(spec: str | None, cwd: Path | None = None) -> tuple[str, str]:
    if not spec:
        return detect_repo(cwd)
    parts = spec.strip().split("/")
    if len(parts) != 2 or not parts[0] or not parts[1]:
        raise GitHubAPIError(f"不正な --repo 指定です: {spec!r}（owner/repo 形式で指定してください）")
    return parts[0], parts[1]


class GitHubClient:
    """Thread-local keep-alive HTTP/HTTPS GitHub API client using stdlib only."""

    def __init__(
        self,
        token: str,
        *,
        host: str = API_HOST,
        port: int | None = None,
        use_https: bool = True,
        timeout: float = 30.0,
        allow_insecure_redirects: bool = False,
    ) -> None:
        self._token = token
        self.host = host
        self.port = port
        self.use_https = use_https
        self.timeout = timeout
        self.allow_insecure_redirects = allow_insecure_redirects
        self._ssl_ctx = ssl.create_default_context() if use_https else None
        self._local = threading.local()
        self._all_conns: list[http.client.HTTPConnection] = []
        self._conn_lock = threading.Lock()
        self.request_count = 0
        self._count_lock = threading.Lock()

    def _conn(self) -> http.client.HTTPConnection:
        conn = getattr(self._local, "conn", None)
        if conn is None:
            if self.use_https:
                conn = http.client.HTTPSConnection(
                    self.host, self.port or 443, timeout=self.timeout, context=self._ssl_ctx
                )
            else:
                conn = http.client.HTTPConnection(self.host, self.port or 80, timeout=self.timeout)
            self._local.conn = conn
            with self._conn_lock:
                self._all_conns.append(conn)
        return conn

    def _reset_conn(self) -> None:
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
            with self._conn_lock:
                if conn in self._all_conns:
                    self._all_conns.remove(conn)
            self._local.conn = None

    def close(self) -> None:
        self._reset_conn()
        with self._conn_lock:
            conns = list(self._all_conns)
            self._all_conns.clear()
        for conn in conns:
            try:
                conn.close()
            except Exception:
                pass

    def _raw_request(
        self,
        method: str,
        path: str,
        body: bytes | None = None,
        *,
        accept: str = "application/vnd.github+json",
    ) -> tuple[int, dict[str, str], bytes]:
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": accept,
            "User-Agent": USER_AGENT,
            "X-GitHub-Api-Version": "2022-11-28",
            "Connection": "keep-alive",
        }
        if body is not None:
            headers["Content-Type"] = "application/json; charset=utf-8"

        last_err: Exception | None = None
        for attempt in range(2):
            try:
                conn = self._conn()
                conn.request(method, path, body=body, headers=headers)
                resp = conn.getresponse()
                data = resp.read()
                resp_headers = {k.lower(): v for k, v in resp.getheaders()}
                with self._count_lock:
                    self.request_count += 1
                return resp.status, resp_headers, data
            except (http.client.HTTPException, OSError) as exc:
                last_err = exc
                self._reset_conn()
                if attempt == 0 and method in ("GET", "HEAD"):
                    continue
                raise GitHubAPIError(_redact(f"GitHub API 通信失敗 ({method} {path}): {exc}", self._token)) from None
        raise GitHubAPIError(_redact(f"GitHub API 通信失敗: {last_err}", self._token))

    def rest_json(self, method: str, path: str, payload: dict | None = None) -> tuple[int, dict | list | None]:
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8") if payload is not None else None
        status, _, data = self._raw_request(method, path, body=body)
        if status >= 400:
            msg = _redact(data.decode("utf-8", "replace")[:400], self._token)
            raise GitHubAPIError(f"GitHub REST {method} {path} failed ({status}): {msg}")
        if not data:
            return status, None
        return status, json.loads(data.decode("utf-8"))

    def graphql(self, query: str, variables: dict) -> dict:
        body = json.dumps({"query": query, "variables": variables}, separators=(",", ":")).encode("utf-8")
        status, _, data = self._raw_request("POST", "/graphql", body=body)
        if status >= 400:
            msg = _redact(data.decode("utf-8", "replace")[:400], self._token)
            raise GitHubAPIError(f"GitHub GraphQL failed ({status}): {msg}")
        parsed = json.loads(data.decode("utf-8"))
        if parsed.get("errors"):
            err_txt = _redact(json.dumps(parsed["errors"], ensure_ascii=False)[:500], self._token)
            raise GitHubAPIError(f"GitHub GraphQL errors: {err_txt}")
        return parsed.get("data") or {}

    def fetch_job_log(self, owner: str, repo: str, job_id: int) -> str:
        """Fetch raw Actions job log, stripping Authorization on cross-origin redirects."""
        path = f"/repos/{owner}/{repo}/actions/jobs/{job_id}/logs"
        status, headers, data = self._raw_request("GET", path, accept="application/vnd.github+json")
        if status in (301, 302, 303, 307, 308):
            loc = headers.get("location", "")
            if not loc:
                raise GitHubAPIError(f"job {job_id} log redirect missing Location")
            parsed = urllib.parse.urlparse(loc)
            if parsed.scheme != "https" and not self.allow_insecure_redirects:
                raise GitHubAPIError(f"非 HTTPS リダイレクト先へのログ取得を拒否しました: {parsed.scheme}")
            if not parsed.hostname:
                raise GitHubAPIError("リダイレクト先ホストが空です")
            # SECURITY: Do NOT send GitHub Bearer token to pre-signed redirect targets.
            r_port = parsed.port or (443 if parsed.scheme == "https" else 80)
            r_path = parsed.path + (f"?{parsed.query}" if parsed.query else "")
            if parsed.scheme == "https":
                rconn: http.client.HTTPConnection = http.client.HTTPSConnection(
                    parsed.hostname, r_port, timeout=self.timeout, context=ssl.create_default_context()
                )
            else:
                rconn = http.client.HTTPConnection(parsed.hostname, r_port, timeout=self.timeout)
            try:
                rconn.request("GET", r_path, headers={"User-Agent": USER_AGENT})
                rresp = rconn.getresponse()
                rdata = rresp.read()
                if rresp.status >= 400:
                    raise GitHubAPIError(f"job {job_id} redirected log fetch failed ({rresp.status})")
                return rdata.decode("utf-8", "replace")
            finally:
                rconn.close()
        if status >= 400:
            raise GitHubAPIError(f"job {job_id} log fetch failed ({status})")
        return data.decode("utf-8", "replace")


def duration_sec(started: str | None, completed: str | None) -> int | None:
    if not started or not completed:
        return None
    try:
        t0 = datetime.fromisoformat(started.replace("Z", "+00:00"))
        t1 = datetime.fromisoformat(completed.replace("Z", "+00:00"))
        return max(0, int(round((t1 - t0).total_seconds())))
    except ValueError:
        return None


def summarize_checks(contexts: list[dict]) -> dict:
    passed = failed = pending = neutral = 0
    items = []
    for ctx in contexts:
        if ctx.get("__typename") == "CheckRun":
            name = ctx.get("name", "")
            status = ctx.get("status", "")
            concl = ctx.get("conclusion") or ""
            url = ctx.get("detailsUrl") or ""
            dur = duration_sec(ctx.get("startedAt"), ctx.get("completedAt"))
            if status != "COMPLETED":
                pending += 1
                state = "PENDING"
            elif concl in ("SUCCESS", "SKIPPED"):
                passed += 1
                state = concl
            elif concl == "NEUTRAL":
                neutral += 1
                state = "NEUTRAL"
            else:
                failed += 1
                state = concl or "FAILURE"
            run_id = job_id = None
            m = JOB_URL_RE.search(url)
            if m:
                run_id, job_id = int(m.group(1)), int(m.group(2))
            items.append({
                "name": name,
                "state": state,
                "duration_sec": dur,
                "run_id": run_id,
                "job_id": job_id,
                "url": url,
            })
        else:
            name = ctx.get("context", "")
            st = (ctx.get("state") or "").upper()
            if st == "SUCCESS":
                passed += 1
            elif st in ("PENDING", "EXPECTED"):
                pending += 1
            else:
                failed += 1
            items.append({
                "name": name,
                "state": st,
                "duration_sec": None,
                "run_id": None,
                "job_id": None,
                "url": ctx.get("targetUrl") or "",
            })
    return {
        "passed": passed,
        "failed": failed,
        "pending": pending,
        "neutral": neutral,
        "items": items,
    }


def extract_log_excerpt(raw_log: str, max_lines: int = 35) -> list[str]:
    clean_lines = [ANSI_RE.sub("", line).rstrip("\r") for line in raw_log.splitlines()]
    matched_idx = [
        i for i, ln in enumerate(clean_lines)
        if FAILURE_LINE_RE.search(TS_PREFIX_RE.sub("", ln))
    ]
    if not matched_idx:
        return clean_lines[-min(max_lines, len(clean_lines)):]
    picked: list[str] = []
    seen: set[int] = set()
    for idx in matched_idx:
        start = max(0, idx - 1)
        end = min(len(clean_lines), idx + 3)
        for j in range(start, end):
            if j not in seen:
                seen.add(j)
                picked.append(clean_lines[j])
                if len(picked) >= max_lines:
                    return picked
    return picked
