"""detections/tests/check-harness-sync.py が、検知テストの道具の版の食い違いを見つけることを確かめる。

CI は道具を入れたイメージを一つ作って使い回すので、各スイートのスクリプトにある版の指定を読まない。
片方だけを変えると、変えたつもりの版は CI で試されない。
標準ライブラリだけを使い、Docker もネットワークも使わない（点検が読むファイルを一時フォルダーへ写す）。
実行: `python3 -m unittest discover -s scripts/tests -p test_detections_harness_sync.py -v`
"""
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ".github/workflows/detections.yml"
SUITES = "detections/tests/"
PINS = {
    "SIGMA_CLI_VERSION": (
        WORKFLOW,
        SUITES + "check-defense-template.sh",
        SUITES + "sigma/run.sh",
        SUITES + "sigma/check.sh",
        SUITES + "sigma_backends/run.sh",
        SUITES + "sigma_backends/check.sh",
        SUITES + "sigma_lint/run.sh",
        SUITES + "sigma_lint/check.sh",
    ),
    "SIGMAHQ_VALIDATORS_VERSION": (WORKFLOW, SUITES + "sigma_lint/run.sh", SUITES + "sigma_lint/check.sh"),
    "PYSIGMA_VERSION": (WORKFLOW, SUITES + "sigma_match/run.sh", SUITES + "sigma_match/check.sh"),
    "PYMISP_VERSION": (WORKFLOW, SUITES + "misp/run.sh"),
}


class DetectionsHarnessSyncTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="liminwall-harness-sync-"))
        self.addCleanup(shutil.rmtree, self.root, True)
        shutil.copytree(ROOT / SUITES, self.root / SUITES)
        (self.root / WORKFLOW).parent.mkdir(parents=True)
        shutil.copyfile(ROOT / WORKFLOW, self.root / WORKFLOW)

    def run_check(self):
        result = subprocess.run(
            [sys.executable, "-I", str(ROOT / SUITES / "check-harness-sync.py")],
            env={**os.environ, "LIMINWALL_REPO_ROOT": str(self.root)},
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=60,
        )
        return result.returncode, result.stdout.decode("utf-8", "replace")

    def test_repository_pins_agree(self):
        code, output = self.run_check()
        self.assertEqual(code, 0, output)

    def test_pin_changed_in_one_place_is_reported(self):
        for name, files in PINS.items():
            for file in files:
                with self.subTest(pin=name, file=file):
                    path = self.root / file
                    original = path.read_text(encoding="utf-8")
                    changed, count = re.subn(rf"(ARG {name}=|{{{name}:-)[^\s}}]+", r"\g<1>0.0.1", original)
                    self.assertEqual(count, 1)
                    path.write_text(changed, encoding="utf-8")
                    code, output = self.run_check()
                    path.write_text(original, encoding="utf-8")
                    self.assertNotEqual(code, 0, output)
                    self.assertIn(file, output)

    def test_pin_without_a_counterpart_is_reported(self):
        for file, pin in ((WORKFLOW, r"ARG PYMISP_VERSION=\S+"), (SUITES + "misp/run.sh", r"\$\{PYMISP_VERSION:-[^}]+\}")):
            with self.subTest(removed_from=file):
                path = self.root / file
                original = path.read_text(encoding="utf-8")
                changed, count = re.subn(pin, "", original)
                self.assertEqual(count, 1)
                path.write_text(changed, encoding="utf-8")
                code, output = self.run_check()
                path.write_text(original, encoding="utf-8")
                self.assertNotEqual(code, 0, output)
                self.assertIn("PYMISP_VERSION", output)


if __name__ == "__main__":
    unittest.main()
