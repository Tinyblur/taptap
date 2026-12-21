#!/usr/bin/env python3
"""Pre-push secret scan for this repo.

Usage:
  python3 factory/check-secrets.py --staged   # scan git staged files (default)
  python3 factory/check-secrets.py --all      # scan all git-tracked files
  python3 factory/check-secrets.py --range A..B  # scan files changed in a commit range

Exits non-zero and prints file:line + rule name (never the secret value) when a
credential/secret pattern or sensitive filename is found. Never prints values.
"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).strip())
SENSITIVE_NAME = re.compile(
    r"(^|/)(\.env(\..+)?|\.npmrc|\.netrc|id_rsa|id_ed25519|id_ecdsa|"
    r"credentials\.json|service-account[^/]*\.json|"
    r"[^/]+\.(pem|key|p12|pfx|keystore|jks|mobileprovision))$",
    re.IGNORECASE,
)
RULES = [
    ("github-token", re.compile(r"gh[pousr]_[A-Za-z0-9]{30,}")),
    ("github-pat", re.compile(r"github_pat_[A-Za-z0-9_]{30,}")),
    ("aws-access-key", re.compile(r"AKIA[0-9A-Z]{16}")),
    ("google-api-key", re.compile(r"AIza[0-9A-Za-z_\-]{35}")),
    ("slack-token", re.compile(r"xox[baprs]-[0-9A-Za-z-]{10,}")),
    ("private-key-block", re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----")),
    ("sk-api-key", re.compile(r"(?<![A-Za-z0-9])sk-[A-Za-z0-9_\-]{20,}")),
    ("bearer-token", re.compile(r"Authorization:\s*Bearer\s+[A-Za-z0-9._\-]{20,}", re.I)),
    ("credential-assignment", re.compile(
        r"(?i)\b(api[_-]?key|secret|token|password|passwd|pwd|access[_-]?key)\b"
        r"\s*[:=]\s*[\"'][A-Za-z0-9_\-]{20,}[\"']"
    )),
]


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True)


def changed_files(mode, range_arg=None):
    if mode == "--range" and range_arg:
        r = git("diff", "--name-only", "--diff-filter=ACMR", range_arg)
    elif mode == "--all":
        r = git("ls-files")
    else:
        r = git("diff", "--cached", "--name-only", "--diff-filter=ACMR")
        if not r.stdout.strip():
            r = git("diff", "--name-only", "--diff-filter=ACMR", "HEAD")
    return [p for p in r.stdout.splitlines() if p.strip()]


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "--staged"
    range_arg = sys.argv[2] if mode == "--range" and len(sys.argv) > 2 else None
    files = changed_files(mode, range_arg)
    findings = []
    scanned = 0
    for rel in files:
        p = ROOT / rel
        if not p.is_file() or p.is_symlink():
            continue
        if SENSITIVE_NAME.search(rel):
            findings.append((rel, 0, "sensitive-filename"))
        try:
            raw = p.read_bytes()
        except OSError:
            continue
        if b"\x00" in raw[:4096]:
            continue
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            text = raw.decode("utf-8", errors="replace")
        scanned += 1
        for i, line in enumerate(text.splitlines(), 1):
            for name, rx in RULES:
                if rx.search(line):
                    findings.append((rel, i, name))
    if findings:
        print(f"[SECRET-SCAN] FAIL: {len(findings)} potential issue(s) in {len(files)} changed file(s)")
        for rel, line, name in findings:
            loc = f"{rel}:{line}" if line else rel
            print(f"  - {loc} ({name})")
        print("Remove/rotate the sensitive content and unstage it before pushing. Values are intentionally not printed.")
        return 1
    print(f"[SECRET-SCAN] OK: scanned {scanned} text file(s), no secrets/sensitive filenames found ({mode}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
