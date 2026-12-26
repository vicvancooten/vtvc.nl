#!/usr/bin/env bash
# Runs one heavy command at a time on this machine, across all checkouts of this repo, so that
# checks started together don't run out of memory. Others wait for their turn.
#
# Usage: scripts/with-slot.sh <command> [arguments...]
set -euo pipefail

if [ $# -eq 0 ]; then
  echo "Usage: scripts/with-slot.sh <command> [arguments...]" >&2
  exit 2
fi

# A command inside a command that already has the slot must not wait for itself. A machine without
# flock (macOS) has no slots.
if [ -n "${VTVC_SLOT_HELD:-}" ] || ! command -v flock >/dev/null; then
  exec "$@"
fi

exec 9>"/tmp/vtvc-nl-$(id -u).slot"
if ! flock --nonblock 9; then
  echo "with-slot: another check is running, waiting for it to finish" >&2
  flock 9
fi

# The slot is free again when this script ends, whatever the command leaves running.
VTVC_SLOT_HELD=1 "$@" 9>&-
