#!/usr/bin/env bash
# The gate that the build skills call. This repo is too small to check only what changed since
# <ref>, so it runs everything.
#
# Usage: scripts/check-since.sh <ref>
set -euo pipefail
cd "$(dirname "$0")/.."
exec pnpm check
