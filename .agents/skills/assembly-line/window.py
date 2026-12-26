#!/usr/bin/env python3
"""Print this Claude Code session's current context-window size in tokens.

Reads the last assistant turn's usage from the session transcript; the scheduler
runs it to measure its budget instead of estimating it.
"""
import glob
import json
import os
import sys

sid = os.environ.get("CLAUDE_CODE_SESSION_ID")
paths = glob.glob(os.path.expanduser(f"~/.claude/projects/*/{sid}.jsonl")) if sid else []
if not paths:
    sys.exit("no transcript for CLAUDE_CODE_SESSION_ID")

size = None
for line in open(paths[0]):
    try:
        msg = json.loads(line)
    except ValueError:
        continue
    usage = msg.get("type") == "assistant" and msg["message"].get("usage")
    if usage:
        size = sum(usage.get(k) or 0 for k in
                   ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
print(f"{round(size / 1000)}k" if size else "0k")
