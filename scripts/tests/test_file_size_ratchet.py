"""実装ファイルの肥大化を防ぐ単調減少ラチェット（File Size Ratchet）テスト。

- 新規追加された非テスト実装ファイルは MAX_NEW_FILE_LINES (800 行) を超えてはならない。
- 既存の 800 行超ファイルは LEGACY_LINE_BUDGETS の上限を 1 行でも超えてはならない。
- 既存ファイルが 800 行以下へ縮小または削除されたら、LEGACY_LINE_BUDGETS からも必ず取り除き、
  二度と肥大化へ戻らないようラチェットを引き締める。
"""

from __future__ import annotations

from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[2]
MAX_NEW_FILE_LINES = 800
SOURCE_EXTS = {".go", ".rs", ".ts", ".tsx", ".js", ".mjs", ".py"}

# ベースライン実測（2026-12-24 時点・55 ファイル）。各 Wave の分割完了ごとに削減する。
LEGACY_LINE_BUDGETS: dict[str, int] = {
    "web/src/lib/mock/data.ts": 4587,
    "internal/core/server/server.go": 4344,
    "web/src/lib/mock/handler.ts": 3775,
    "web/src/app/(main)/function/tasks/page.tsx": 3476,
    "internal/core/server/server_mgmt.go": 2594,
    "internal/containment/traffic/traffic.go": 2360,
    "internal/core/server/manager.go": 2308,
    "web/src/app/(main)/function/tasks/detail/_tabs/sessions-tab.tsx": 2249,
    "internal/core/db/exploration.go": 2146,
    "internal/ai/agent/tools.go": 2066,
    "web/src/lib/types.ts": 2013,
    "web/src/app/(main)/chat/page.tsx": 1623,
    "web/src/app/(main)/game/page.tsx": 1467,
    "internal/core/db/assets.go": 1460,
    "internal/defense/game/engine.go": 1433,
    "web/src/components/agent-editor.tsx": 1384,
    "web/src/lib/api.ts": 1375,
    "web/src/app/(main)/system/skills/page.tsx": 1356,
    "web/src/app/(main)/function/tasks/detail/_tabs/overview-tab.tsx": 1310,
    "internal/core/server/engine.go": 1294,
    "scripts/ci/gh_dev_fast.py": 1290,
    "web/src/app/(main)/function/findings/page.tsx": 1272,
    "internal/core/server/dto.go": 1270,
    "web/src/app/(main)/offensive/page.tsx": 1252,
    "rust/liminwall-accel/src/webfetch.rs": 1251,
    "web/src/app/(main)/function/assets/page.tsx": 1242,
    "internal/ai/webfetch/stream_parse.go": 1204,
    "internal/core/db/config.go": 1199,
    "web/src/components/finding-investigation-panel.tsx": 1141,
    "internal/defense/game/stages.go": 1118,
    "internal/core/server/ai_studio.go": 1091,
    "web/src/components/closed-loop-live-panel.tsx": 1074,
    "web/src/components/closed-loop-range-panel.tsx": 1074,
    "internal/core/server/task_archive_package.go": 1071,
    "web/src/app/(main)/system/llm/page.tsx": 983,
    "web/src/app/(main)/system/tools/page.tsx": 962,
    "web/src/components/transcript.tsx": 962,
    "web/src/components/approval-records.tsx": 960,
    "web/scripts/ui-audit.mjs": 955,
    "internal/core/server/orchestration.go": 954,
    "internal/core/db/closedloop_live.go": 928,
    "internal/containment/intercept/intercept.go": 923,
    "detections/triage/liminwall_host_triage.py": 911,
    "internal/core/server/conversations.go": 907,
    "web/src/app/(main)/system/intercept/page.tsx": 902,
    "internal/containment/launcher/launcher.go": 869,
    "internal/core/db/task_archives_restore.go": 863,
    "web/src/components/finding-defense-execution-panel.tsx": 847,
    "internal/containment/runner/runner_linux.go": 841,
    "web/src/app/(main)/function/traffic/page.tsx": 837,
    "internal/core/db/purple_execution.go": 833,
    "internal/core/server/customtool.go": 820,
    "internal/core/db/findings.go": 816,
    "internal/core/db/companies.go": 814,
    "internal/core/db/task_archives.go": 813,
}


def is_counted_impl_file(rel: str) -> bool:
    """行数ラチェット対象の非テスト実装ファイルかどうかを返す。"""
    p = Path(rel)
    if p.suffix not in SOURCE_EXTS:
        return False
    if rel.endswith("_test.go") or ".test." in p.name or p.name.startswith("test_"):
        return False
    if any(part in rel for part in ("dictionaries/", "node_modules/", ".min.")):
        return False
    return True


def collect_impl_line_counts(root: Path) -> dict[str, int]:
    """追跡中（＋未追跡の作業ツリー上の新規実装ファイル）の行数を集計する。"""
    tracked = subprocess.check_output(
        ["git", "-C", str(root), "ls-files"],
        text=True,
    ).splitlines()
    untracked = subprocess.check_output(
        ["git", "-C", str(root), "ls-files", "--others", "--exclude-standard"],
        text=True,
    ).splitlines()
    counts: dict[str, int] = {}
    for rel in sorted(set(tracked) | set(untracked)):
        if not is_counted_impl_file(rel):
            continue
        file_path = root / rel
        if not file_path.is_file():
            continue
        counts[rel] = len(file_path.read_text(encoding="utf-8", errors="replace").splitlines())
    return counts


def evaluate_ratchet(
    counts: dict[str, int],
    budgets: dict[str, int],
    max_new_lines: int = MAX_NEW_FILE_LINES,
) -> list[str]:
    """新規超過・既存肥大化・不要になった旧予算エントリの違反一覧を返す。"""
    violations: list[str] = []
    for rel, lines in sorted(counts.items()):
        if rel in budgets:
            cap = budgets[rel]
            if lines > cap:
                violations.append(f"legacy file grew beyond budget: {rel} ({lines} > {cap})")
        elif lines > max_new_lines:
            violations.append(f"new/unlisted file exceeds {max_new_lines} lines: {rel} ({lines})")

    for rel, cap in sorted(budgets.items()):
        actual = counts.get(rel)
        if actual is None:
            violations.append(f"stale ratchet entry (file deleted): remove {rel} from LEGACY_LINE_BUDGETS")
        elif actual <= max_new_lines:
            violations.append(
                f"ratchet ready to tighten: {rel} is now {actual} <= {max_new_lines} lines; remove from LEGACY_LINE_BUDGETS"
            )
    return violations


class FileSizeRatchetTests(unittest.TestCase):
    def test_ratchet_catches_new_oversized_growth_and_stale_entries(self) -> None:
        budgets = {"a.go": 1000, "b.go": 900, "gone.go": 850}
        counts = {"a.go": 1001, "b.go": 750, "brand_new.ts": 801, "ok.ts": 400}
        violations = evaluate_ratchet(counts, budgets, max_new_lines=800)
        self.assertEqual(len(violations), 4)
        self.assertTrue(any("legacy file grew beyond budget: a.go" in v for v in violations))
        self.assertTrue(any("new/unlisted file exceeds 800 lines: brand_new.ts" in v for v in violations))
        self.assertTrue(any("ratchet ready to tighten: b.go" in v for v in violations))
        self.assertTrue(any("stale ratchet entry (file deleted): remove gone.go" in v for v in violations))

    def test_live_repository_respects_file_size_ratchet(self) -> None:
        counts = collect_impl_line_counts(ROOT)
        violations = evaluate_ratchet(counts, LEGACY_LINE_BUDGETS, max_new_lines=MAX_NEW_FILE_LINES)
        self.assertEqual(violations, [], "ファイル行数ラチェット違反:\n" + "\n".join(violations))


if __name__ == "__main__":
    unittest.main()
