"""scripts/release/build.sh の並列ビルドが、途中の失敗と中断を取りこぼさないことを確かめる。

標準ライブラリと bash だけを使い、ネットワークには接続しない。本物のビルドもしない
（build.sh を最小のツリーへ写し、PATH の先頭に偽の go・cp・zip・sha256sum・shasum を置く）。
実行: `python3 -m unittest discover -s scripts/tests -p test_release_build_sh.py -v`
"""
import os
from pathlib import Path
import shutil
import signal
import subprocess
import tempfile
import time
import unittest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "release" / "build.sh"
ARCHIVES = ["liminwall-9.9.9-darwin-arm64.zip", "liminwall-9.9.9-linux-amd64.zip"]

# どの偽コマンドも、LIMINWALL_TEST_FAIL が自分の名前のときだけ、darwin/arm64 の分で失敗する。
FAKE_COMMANDS = {
    "go": """\
while [ $# -gt 1 ] && [ "$1" != -o ]; do shift; done
[ "$LIMINWALL_TEST_FAIL:$GOOS" = go:darwin ] && exit 1
if [ -n "$LIMINWALL_TEST_HOLD" ]; then
  trap ': > "$LIMINWALL_TEST_HOLD/$GOOS.stopped"; exit 1' TERM
  : > "$LIMINWALL_TEST_HOLD/$GOOS.started"
  # 止められなかったときも、いつかは終わる。
  i=0
  while [ "$i" -lt 200 ]; do sleep 0.05; i=$((i + 1)); done
fi
echo binary > "$2"
""",
    "cp": """\
case "$LIMINWALL_TEST_FAIL:$*" in "cp:-R skills "*darwin-arm64*) exit 1 ;; esac
exec /bin/cp "$@"
""",
    "zip": """\
case "$LIMINWALL_TEST_FAIL:$4" in zip:*darwin-arm64*) exit 15 ;; esac
echo archive > "$4"
""",
    "sha256sum": """\
case "$LIMINWALL_TEST_FAIL:$1" in sha256sum:*darwin-arm64*) exit 1 ;; esac
echo "0000  $1"
""",
    "shasum": """\
case "$LIMINWALL_TEST_FAIL:$3" in shasum:*darwin-arm64*) exit 1 ;; esac
echo "0000  $3"
""",
}


def find_bash():
    bash = shutil.which("bash")
    if bash is None:
        raise RuntimeError("bash が見つかりません")
    # Windows の System32 の bash は WSL を起動する。この試験では使わない。
    if os.name == "nt" and "system32" in bash.lower():
        raise RuntimeError(f"WSL の bash は使いません: {bash}")
    return bash


def default_signals():
    # 裏や nohup で動かしたテストは、INT や HUP を無視する設定を引き継ぐ。bash はそれを元に戻せない。
    for number in (signal.SIGHUP, signal.SIGINT, signal.SIGTERM):
        signal.signal(number, signal.SIG_DFL)


class ReleaseBuildShTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="liminwall-build-sh-"))
        self.addCleanup(shutil.rmtree, self.root, True)
        self.sums = self.root / "dist" / "SHA256SUMS"
        for name in ("internal/core/server/webui/dist/index.html", "skills/a/SKILL.md", "start.sh", "start.bat", "config.example.json"):
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("x\n", encoding="utf-8")
        script = self.root / "scripts" / "release" / "build.sh"
        script.parent.mkdir(parents=True)
        shutil.copyfile(SCRIPT, script)
        fakebin = self.root / "fakebin"
        fakebin.mkdir()
        for name, body in FAKE_COMMANDS.items():
            with open(fakebin / name, "w", encoding="utf-8", newline="\n") as f:
                f.write("#!/bin/sh\n" + body)
            (fakebin / name).chmod(0o755)
        # 手元の LIMINWALL_OUTPUT_DIR などが残っていると、このツリーの外へ書いてしまう。
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("LIMINWALL_")}
        self.env.update(
            PATH=str(fakebin) + os.pathsep + os.environ.get("PATH", ""),
            LIMINWALL_SKIP_FRONTEND="1",
            LIMINWALL_BUILD_VERSION="v9.9.9",
            LIMINWALL_BUILD_JOBS="2",
            LIMINWALL_TARGETS="darwin/arm64,linux/amd64",
            LIMINWALL_TEST_FAIL="",
            LIMINWALL_TEST_HOLD="",
        )

    def build(self, **env):
        result = subprocess.run(
            [find_bash(), "scripts/release/build.sh", "--release"],
            cwd=self.root,
            env={**self.env, **env},
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=60,
        )
        return result.returncode, result.stdout.decode("utf-8", "replace")

    def test_successful_build_lists_every_archive(self):
        code, output = self.build()
        self.assertEqual(code, 0, output)
        self.assertEqual([line.split()[1] for line in self.sums.read_text(encoding="utf-8").splitlines()], ARCHIVES)

    def assert_step_failure_stops_the_release(self, step):
        code, output = self.build(LIMINWALL_TEST_FAIL=step)
        self.assertNotEqual(code, 0, output)
        self.assertFalse(self.sums.exists(), output)

    def test_compile_failure_in_one_target_fails_the_build(self):
        self.assert_step_failure_stops_the_release("go")

    def test_copy_failure_in_one_target_fails_the_build(self):
        self.assert_step_failure_stops_the_release("cp")

    def test_zip_failure_in_one_target_fails_the_build(self):
        self.assert_step_failure_stops_the_release("zip")

    def test_sha256sum_failure_before_the_last_archive_fails_the_build(self):
        code, output = self.build(LIMINWALL_TEST_FAIL="sha256sum")
        self.assertNotEqual(code, 0, output)

    def test_shasum_failure_before_the_last_archive_fails_the_build(self):
        # sha256sum の無い環境（macOS など）と同じ分岐へ進ませる。
        hide = self.root / "hide-sha256sum.sh"
        hide.write_bytes(b'command() { [ "$*" = "-v sha256sum" ] && return 1; builtin command "$@"; }\n')
        code, output = self.build(LIMINWALL_TEST_FAIL="shasum", BASH_ENV=hide.as_posix())
        self.assertNotEqual(code, 0, output)

    def assert_signal_stops_background_builds(self, signal_name, expected_code):
        hold = self.root / "hold"
        hold.mkdir()

        def reached(state):
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline:
                if len(list(hold.glob(f"*.{state}"))) == 2:
                    return True
                time.sleep(0.02)
            return False

        # Windows の Python からは Git Bash のプロセスへ INT や TERM を届けられないので、bash から送る。
        # set -m が無いと、裏で始めた build.sh は INT を無視する設定を引き継ぐ。
        driver = 'set -m; "$BASH" scripts/release/build.sh --release & read -r _; kill -s "$1" "$!"; wait "$!"'
        with open(self.root / "output.log", "wb") as log:
            process = subprocess.Popen(
                [find_bash(), "-c", driver, "driver", signal_name],
                cwd=self.root,
                env={**self.env, "LIMINWALL_TEST_HOLD": hold.as_posix()},
                stdin=subprocess.PIPE,
                stdout=log,
                stderr=subprocess.STDOUT,
                preexec_fn=None if os.name == "nt" else default_signals,
            )
            started = reached("started")
            process.communicate(b"\n", timeout=60)
        output = (self.root / "output.log").read_text(encoding="utf-8", errors="replace")
        self.assertTrue(started, output)
        self.assertEqual(process.returncode, expected_code, output)
        self.assertTrue(reached("stopped"), f"{signal_name} のあとも裏のビルドが動いています")

    def test_term_stops_background_builds(self):
        self.assert_signal_stops_background_builds("TERM", 143)

    def test_int_stops_background_builds(self):
        self.assert_signal_stops_background_builds("INT", 130)

    def test_hup_stops_background_builds(self):
        self.assert_signal_stops_background_builds("HUP", 129)


if __name__ == "__main__":
    unittest.main()
