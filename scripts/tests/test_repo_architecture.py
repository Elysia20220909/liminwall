"""リポジトリ全体の Go パッケージ依存方向と循環禁止を機械検証する。

Go のビルド環境に依存せず Python 標準ライブラリだけで動作し、CI の `docs-and-scripts`
ジョブ（`python3 -m unittest discover -s scripts/tests`）から毎回実行される。
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path
import re
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[2]
MODULE_PREFIX = "github.com/Elysia20220909/liminwall/"

_BLOCK_COMMENT_RE = re.compile(r"/\*[\s\S]*?\*/")
_LINE_COMMENT_RE = re.compile(r"//[^\n]*")
_IMPORT_SINGLE_RE = re.compile(r'^\s*import\s+(?:[A-Za-z0-9_.]+\s+)?"([^"]+)"', re.M)
_IMPORT_BLOCK_RE = re.compile(r"^\s*import\s*\(([\s\S]*?)\)", re.M)
_QUOTED_PATH_RE = re.compile(r'"([^"]+)"')


def strip_go_comments(src: str) -> str:
    """Go の行コメント・ブロックコメントを除去する。"""
    without_block = _BLOCK_COMMENT_RE.sub("", src)
    return _LINE_COMMENT_RE.sub("", without_block)


def extract_internal_imports(src: str) -> set[str]:
    """Go ソースコードから同一モジュール内の import パス集合を抽出する。"""
    cleaned = strip_go_comments(src)
    found: set[str] = set()
    for match in _IMPORT_SINGLE_RE.finditer(cleaned):
        path = match.group(1)
        if path.startswith(MODULE_PREFIX):
            found.add(path[len(MODULE_PREFIX) :])
    for block in _IMPORT_BLOCK_RE.finditer(cleaned):
        for match in _QUOTED_PATH_RE.finditer(block.group(1)):
            path = match.group(1)
            if path.startswith(MODULE_PREFIX):
                found.add(path[len(MODULE_PREFIX) :])
    return found


def build_go_import_graph(root: Path) -> dict[str, set[str]]:
    """追跡中の非テスト Go ファイルから package -> imported packages グラフを構築する。"""
    tracked = subprocess.check_output(
        ["git", "-C", str(root), "ls-files", "*.go"],
        text=True,
    ).splitlines()
    graph: dict[str, set[str]] = defaultdict(set)
    for rel in tracked:
        if rel.endswith("_test.go"):
            continue
        file_path = root / rel
        if not file_path.is_file():
            continue
        pkg = Path(rel).parent.as_posix()
        graph.setdefault(pkg, set())
        imports = extract_internal_imports(file_path.read_text(encoding="utf-8", errors="replace"))
        for target in imports:
            if target != pkg:
                graph[pkg].add(target)
                graph.setdefault(target, set())
    return dict(graph)


def evaluate_layer_rules(graph: dict[str, set[str]]) -> list[str]:
    """定義済みの層間依存ルール違反を全件返す。"""
    violations: list[str] = []
    for src, targets in sorted(graph.items()):
        for dst in sorted(targets):
            if src.startswith("internal/") and dst.startswith("cmd/"):
                violations.append(f"internal->cmd forbidden: {src} -> {dst}")
            if src.startswith("internal/") and dst == "internal/core/server":
                violations.append(f"internal->server forbidden: {src} -> {dst}")
            if src.startswith("internal/security/"):
                allowed = dst.startswith("internal/security/") or dst == "internal/core/locale"
                if not allowed:
                    violations.append(f"security isolation violated: {src} -> {dst}")
            if src.startswith("internal/containment/"):
                if dst.startswith(("internal/ai/", "internal/defense/", "cmd/")) or dst == "internal/core/server":
                    violations.append(f"containment isolation violated: {src} -> {dst}")
            if src.startswith("internal/defense/"):
                if dst.startswith(("internal/ai/", "cmd/")) or dst == "internal/core/server":
                    violations.append(f"defense isolation violated: {src} -> {dst}")
    return violations


def find_cycles(graph: dict[str, set[str]]) -> list[list[str]]:
    """有向グラフ内の循環参照を検出する。"""
    state: dict[str, int] = {}  # 0=unvisited, 1=visiting, 2=done
    stack: list[str] = []
    cycles: list[list[str]] = []

    def dfs(node: str) -> None:
        state[node] = 1
        stack.append(node)
        for nxt in sorted(graph.get(node, ())):
            nxt_state = state.get(nxt, 0)
            if nxt_state == 1:
                idx = stack.index(nxt)
                cycles.append(stack[idx:] + [nxt])
            elif nxt_state == 0:
                dfs(nxt)
        stack.pop()
        state[node] = 2

    for node in sorted(graph):
        if state.get(node, 0) == 0:
            dfs(node)
    return cycles


class RepoArchitectureTests(unittest.TestCase):
    def test_layer_rules_catch_forbidden_edges_and_cycles(self) -> None:
        bad_graph = {
            "internal/security/secretbox": {"internal/core/db"},
            "internal/core/db": {"internal/core/server"},
            "internal/core/server": {"internal/core/db"},
            "internal/containment/ice": {"internal/ai/agent"},
            "internal/defense/game": {"internal/ai/agent"},
            "internal/ai/agent": {"cmd/liminwall"},
        }
        violations = evaluate_layer_rules(bad_graph)
        self.assertGreaterEqual(len(violations), 5)
        self.assertTrue(any("security isolation violated" in v for v in violations))
        self.assertTrue(any("internal->server forbidden" in v for v in violations))
        self.assertTrue(any("containment isolation violated" in v for v in violations))
        self.assertTrue(any("defense isolation violated" in v for v in violations))
        self.assertTrue(any("internal->cmd forbidden" in v for v in violations))
        cycles = find_cycles(bad_graph)
        self.assertTrue(cycles, "循環参照を検出できること")

    def test_live_go_dependency_direction_invariants(self) -> None:
        graph = build_go_import_graph(ROOT)
        self.assertIn("internal/core/server", graph)
        self.assertIn("internal/core/db", graph)
        violations = evaluate_layer_rules(graph)
        self.assertEqual(violations, [], "Go 層間依存ルール違反:\n" + "\n".join(violations))

    def test_live_go_package_graph_is_acyclic(self) -> None:
        graph = build_go_import_graph(ROOT)
        cycles = find_cycles(graph)
        formatted = [" -> ".join(c) for c in cycles]
        self.assertEqual(cycles, [], "Go パッケージ循環依存:\n" + "\n".join(formatted))


if __name__ == "__main__":
    unittest.main()
