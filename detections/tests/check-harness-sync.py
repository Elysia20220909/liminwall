#!/usr/bin/env python3
#
# Harness self-consistency check for the detection test suites. check-harness-sync.sh
# launches this inside a Python container with the detection tree and the CI
# workflow mounted read-only under /repo. It proves the one thing the eight
# detection suites cannot: that run-all.sh, the CI workflow, and the suite
# directories on disk all name the same suites in the same order.
#
# run-all.sh, CONTRIBUTING, and this directory's README all promise that
# "run-all.sh runs the same suites as CI, in the same order." Nothing enforced
# that promise. A suite added to only one of the three places — a new CI step with
# no SUITES entry, or a new directory never wired into either — passes every
# per-suite test while quietly breaking the promise: run-all.sh and CI run
# different sets, so a green run-all.sh locally no longer implies a green CI. This
# check closes that gap the same way the indicator test closes the
# CI-paths / pre-commit-regex gap: it reads the three sources of truth and asserts
# they agree.
#
#   A = the SUITES="..." list in run-all.sh                       (ordered)
#   B = the per-suite `run: detections/tests/<x>/run.sh` steps     (ordered)
#       in .github/workflows/detections.yml
#   C = the subdirectories of detections/tests/ that carry a       (a set)
#       run.sh
#
# It asserts A == B as ordered lists (so the documented "same order as CI" holds)
# and set(A) == C (so no directory is orphaned and no listed suite is missing on
# disk).
#
# It also compares the tool versions. CI builds one image with every pinned tool in
# it, and a suite that finds its tool preinstalled never reads its own pin, so a
# version changed only in the scripts would stay untested while CI is green. Each
# `ARG <NAME>_VERSION=` in the workflow must therefore equal every
# `${<NAME>_VERSION:-...}` default in the scripts under detections/tests/.
#
# It is deliberately not a detection suite: it is not in SUITES, not a
# `.../run.sh` CI step, and not a run.sh directory, so it never counts itself and
# the eight detection suites stay eight.
#
# It parses only the stable machine-readable lines (the SUITES assignment, the
# `run:` steps, the version pins, the directory listing), never prose or the
# example-output blocks in the READMEs, so it cannot go brittle on documentation
# wording.
#
# Pure standard library (the slim image already ships python3); nothing is
# installed and nothing is written to the repo. Exits non-zero on any mismatch.
#
# Usage. check-harness-sync.sh runs this inside Docker with the repo mounted at
# /repo, which is why ROOT defaults to /repo below. To run it directly on the
# host instead, point LIMINWALL_REPO_ROOT at the repo root:
#
#     LIMINWALL_REPO_ROOT="$(git rev-parse --show-toplevel)" \
#         python3 detections/tests/check-harness-sync.py

import glob
import os
import re
import sys

# Default to /repo inside Docker (check-harness-sync.sh mounts the repo there),
# falling back to this script's repository root when run directly on the host.
_DEFAULT_ROOT = "/repo"
_SCRIPT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ROOT_FROM_ENV = "LIMINWALL_REPO_ROOT" in os.environ
if ROOT_FROM_ENV:
    ROOT = os.environ["LIMINWALL_REPO_ROOT"]
elif os.path.exists(os.path.join(_DEFAULT_ROOT, "detections", "tests", "run-all.sh")):
    ROOT = _DEFAULT_ROOT
elif os.path.exists(os.path.join(_SCRIPT_ROOT, "detections", "tests", "run-all.sh")):
    ROOT = _SCRIPT_ROOT
else:
    ROOT = _DEFAULT_ROOT
TESTS_DIR = os.path.join(ROOT, "detections", "tests")
RUN_ALL = os.path.join(TESTS_DIR, "run-all.sh")
CI_WORKFLOW = os.path.join(ROOT, ".github", "workflows", "detections.yml")


def fail(msg):
    print(f"FAIL: {msg}", file=sys.stderr)
    sys.exit(1)


def suites_from_run_all(path):
    """Ordered suite names in the SUITES="..." assignment in run-all.sh."""
    with open(path, encoding="utf-8") as f:
        text = f.read()
    m = re.search(r'^SUITES="([^"]*)"', text, re.MULTILINE)
    if not m:
        fail(f'could not find a SUITES="..." assignment in {path}')
    names = m.group(1).split()
    if not names:
        fail(f"SUITES in {path} is empty")
    return names


def suites_from_ci(path):
    """Ordered suite names invoked in the CI workflow (supports both per-suite
    `run: detections/tests/<suite>/run.sh` steps and parallel
    `launch <suite> detections/tests/<suite>/run.sh` invocations)."""
    names = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            m = re.match(
                r"^(?:run:\s*|launch\s+(\S+)\s+)detections/tests/([^/\s]+)/run\.sh\s*$",
                stripped,
            )
            if m:
                alias, suite = m.group(1), m.group(2)
                if alias is not None and alias != suite:
                    fail(
                        f"CI workflow launch label {alias!r} does not match "
                        f"suite path {suite!r} in {path}"
                    )
                names.append(suite)
    if not names:
        fail(f"found no `detections/tests/<suite>/run.sh` invocations in {path}")
    return names


def suites_from_dirs(path):
    """Suite directories under detections/tests/ that carry a run.sh."""
    names = set()
    for entry in sorted(os.listdir(path)):
        d = os.path.join(path, entry)
        if os.path.isdir(d) and os.path.isfile(os.path.join(d, "run.sh")):
            names.add(entry)
    if not names:
        fail(f"found no suite directories with a run.sh under {path}")
    return names


def version_pins():
    """{pin name: {file: version}} for the shared CI image and the suite scripts."""
    pins = {}
    sources = [(CI_WORKFLOW, r"^\s*ARG (\w+_VERSION)=(\S+)")]
    for script in sorted(glob.glob(os.path.join(TESTS_DIR, "**", "*.sh"), recursive=True)):
        sources.append((script, r"\$\{(\w+_VERSION):-([^}]+)\}"))
    for path, pattern in sources:
        name = os.path.relpath(path, ROOT).replace(os.sep, "/")
        with open(path, encoding="utf-8") as f:
            for pin, version in re.findall(pattern, f.read(), re.MULTILINE):
                pins.setdefault(pin, {})[name] = version
    return pins


def main():
    for p in (RUN_ALL, CI_WORKFLOW, TESTS_DIR):
        if not os.path.exists(p):
            hint = ""
            if not ROOT_FROM_ENV:
                hint = (
                    "\n       LIMINWALL_REPO_ROOT is unset, so ROOT defaulted to /repo "
                    "(the path check-harness-sync.sh mounts the repo at inside Docker).\n"
                    "       To run this script directly on the host, point it at the "
                    "repo root:\n"
                    '         LIMINWALL_REPO_ROOT="$(git rev-parse --show-toplevel)" '
                    "python3 detections/tests/check-harness-sync.py\n"
                    "       or use the Docker wrapper: "
                    "detections/tests/check-harness-sync.sh"
                )
            fail(f"missing expected path: {p}{hint}")

    a = suites_from_run_all(RUN_ALL)
    b = suites_from_ci(CI_WORKFLOW)
    c = suites_from_dirs(TESTS_DIR)

    errors = []

    # A name repeated in an ordered source would make the comparisons below read
    # misleadingly, so surface it on its own first.
    for label, seq in (("run-all.sh SUITES", a), ("CI steps", b)):
        if len(seq) != len(set(seq)):
            dupes = sorted({x for x in seq if seq.count(x) > 1})
            errors.append(f"{label} names a suite more than once: {dupes}")

    if a != b:
        errors.append(
            "run-all.sh SUITES and the CI steps disagree (order matters: "
            "run-all.sh promises the same order as CI):\n"
            f"    run-all.sh: {a}\n"
            f"    CI steps  : {b}"
        )

    if set(a) != c:
        detail = []
        only_listed = sorted(set(a) - c)
        only_on_disk = sorted(c - set(a))
        if only_listed:
            detail.append(
                f"    listed in run-all.sh but no run.sh directory: {only_listed}"
            )
        if only_on_disk:
            detail.append(
                f"    run.sh directory present but not in run-all.sh: {only_on_disk}"
            )
        errors.append(
            "run-all.sh SUITES and the suite directories disagree:\n"
            + "\n".join(detail)
        )

    workflow = os.path.relpath(CI_WORKFLOW, ROOT).replace(os.sep, "/")
    pins = version_pins()
    for pin, versions in sorted(pins.items()):
        if workflow not in versions or len(versions) < 2 or len(set(versions.values())) > 1:
            versions.setdefault(workflow, "(missing)")
            errors.append(
                f"{pin} must be the same in the shared CI image and in the suite scripts:\n"
                + "\n".join(f"    {version:12} {name}" for name, version in sorted(versions.items()))
            )

    if errors:
        print("detection test harness is OUT OF SYNC:\n", file=sys.stderr)
        for e in errors:
            print(e + "\n", file=sys.stderr)
        print(
            "Wire a new suite into all three (SUITES in run-all.sh, a step in "
            ".github/workflows/detections.yml, and a run.sh directory), and change a "
            "version in every place at once, so a local run-all.sh runs exactly what "
            "CI runs.",
            file=sys.stderr,
        )
        sys.exit(1)

    print(
        f"harness sync OK: run-all.sh, CI, and {len(c)} suite directories "
        "name the same suites in the same order:"
    )
    print("    " + " ".join(a))
    print(f"    same versions in the shared CI image and the scripts: {', '.join(sorted(pins))}")


if __name__ == "__main__":
    main()
