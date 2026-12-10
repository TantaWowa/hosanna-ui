#!/usr/bin/env python3
"""Reject tracked proof outputs, including files force-added through .gitignore."""

import pathlib
import re
import subprocess
import sys

media = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".svg", ".bmp", ".tif", ".tiff", ".mp4", ".mov", ".webm", ".m4v", ".avi", ".mkv"}
outputs = media | {".log", ".txt", ".json", ".jsonl", ".ndjson", ".html", ".har", ".zip", ".gz", ".csv", ".tsv", ".xml", ".pdf"}
output_directory = re.compile(
    r"(^|/)(artifacts|pr-evidence|test-results|playwright-report|blob-report|"
    r"proofs?|evidence|screenshots?|recordings?|test-recordings|[^/]+-evidence|"
    r"[^/]+-receipts|\.codex/visualizations)(/|$)", re.IGNORECASE
)
proof_filename = re.compile(r"(^|[-_.])(proof|regression|screenshot|recording)([-_.]|$)", re.IGNORECASE)

# These authored diagrams describe regression testing; they are not test output.
# website/diagrams/specs/delivery.mjs owns them, and website validation checks all
# three generated variants. Keep this exception limited to their exact paths.
documentation_diagrams = {
    f"website/static/img/diagrams/{name}{variant}.svg"
    for name in ("regression-testing-architecture", "visual-regression-lifecycle")
    for variant in ("", ".light", ".dark")
}

root = subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).strip()
paths = subprocess.check_output(["git", "ls-files", "-z"], cwd=root).decode().split("\0")
rejected = []
for path in filter(None, paths):
    if path in documentation_diagrams:
        continue
    file = pathlib.PurePosixPath(path)
    suffix = file.suffix.lower()
    if (
        (suffix in outputs and output_directory.search(path))
        or (suffix in media and proof_filename.search(file.name))
        or (suffix in media and len(file.parts) == 1 and file.name.startswith("tmp-"))
        or (suffix == ".log" and ".cursor" in file.parts and file.name.startswith("debug-"))
    ):
        rejected.append(path)

if rejected:
    print("Generated proof outputs must be CI artifacts or PR attachments, not Git files:", file=sys.stderr)
    for path in rejected:
        print(f"  {path}", file=sys.stderr)
    sys.exit(1)
print("No committed proof artifacts.")
