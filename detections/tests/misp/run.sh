#!/usr/bin/env bash
#
# Reproducible consistency test for the MISP-format export of the Liminwall
# indicators (see check.py for the assertions). It proves two things no other
# detection test does: that detections/indicators/liminwall_indicators.misp.json is
# a MISP document pymisp actually parses (every attribute type/category is a real
# MISP type a server would accept), and that it stays row-for-row in sync with
# the source-of-truth CSV it is generated from — same values, the intended MISP
# type/category per indicator, and a to_ids/disable_correlation flag that mirrors
# the CSV's own honesty (rule-backed = actionable; host-forensic = triage hint).
#
# No host dependency beyond Docker: pymisp is pinned and installed inside the
# container, and the detection tree and CI workflow are mounted read-only.
# Nothing is installed on the host and nothing is written to the repo tree.
#
# Usage:   detections/tests/misp/run.sh
# Env:     PYTHON_IMAGE          (default python:3.12-slim)
#          LIMINWALL_SIGMA_IMAGE (optional prebuilt image with isolated pymisp venv)
#          LIMINWALL_PIP_CACHE_DIR (optional host dir mounted as /root/.cache/pip)
#          PYMISP_VERSION        (default 2.5.34.4 — the pinned reference version)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
PYTHON_IMAGE="${PYTHON_IMAGE:-python:3.12-slim}"
IMAGE="${LIMINWALL_SIGMA_IMAGE:-$PYTHON_IMAGE}"
PYMISP_VERSION="${PYMISP_VERSION:-2.5.34.4}"

docker_args=(
  --rm
  -e LIMINWALL_REPO_ROOT=/repo
  -e PYMISP_VERSION="$PYMISP_VERSION"
  -v "$REPO/detections:/repo/detections:ro"
  -v "$REPO/.github:/repo/.github:ro"
  -v "$HERE:/src:ro"
)
if [ -n "${LIMINWALL_PIP_CACHE_DIR:-}" ]; then
  docker_args+=(-v "$LIMINWALL_PIP_CACHE_DIR:/root/.cache/pip")
fi
docker run "${docker_args[@]}" \
  "$IMAGE" sh -ec '
    if [ "${LIMINWALL_SIGMA_PREINSTALLED:-0}" = "1" ] && [ -x /opt/venvs/misp/bin/python3 ]; then
      exec /opt/venvs/misp/bin/python3 /src/check.py
    fi
    pip install --quiet --disable-pip-version-check "pymisp==${PYMISP_VERSION}"
    exec python3 /src/check.py
  '
