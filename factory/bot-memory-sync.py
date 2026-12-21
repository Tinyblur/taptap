#!/usr/bin/env python3
"""Sync the 7 persistent bots' SOUL/MEMORY between this Mac and the git repo.

Why: Orca stores bot identity in ~/.orca/bots/<home> on each machine; those files
are not in git and do not sync automatically between Macs. This script keeps a
sanitized snapshot in factory/bot-memory/<home>/ so the other Mac can pull and
import it.

Usage:
  python3 factory/bot-memory-sync.py status
  python3 factory/bot-memory-sync.py export [--push] [--force]
  python3 factory/bot-memory-sync.py import [--dry-run] [--force]
  python3 factory/bot-memory-sync.py check

Only SOUL.md, MEMORY.md and memory/**/*.md are synced; Orca-managed files
(bot.json, AGENTS.md, CLAUDE.md, skills) are left alone. A secret scan runs on
every source file before writing; matches abort the operation and never print
secret values.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SNAPSHOT = REPO / "factory" / "bot-memory"
LOCAL_ROOT = Path.home() / ".orca" / "bots"
BACKUP_ROOT = Path.home() / ".orca" / "bot-memory-backup"
STATE_FILE = LOCAL_ROOT / ".memory-sync-state.json"

HOMES = {
    "bot": "游戏产品经理",
    "ued": "UED交互设计师",
    "bot-2": "游戏美术",
    "h5": "H5游戏研发",
    "qa": "QA测试工程师",
    "bot-3": "法务合规专员",
    "bot-4": "资深游戏运营",
}

RULES = [
    ("github-token", re.compile(r"gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}")),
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


def allowed_files(root: Path):
    out = []
    for name in ("SOUL.md", "MEMORY.md"):
        p = root / name
        if p.is_file():
            out.append((name, p))
    mem = root / "memory"
    if mem.is_dir():
        for p in sorted(mem.rglob("*.md")):
            if p.is_file():
                out.append((str(p.relative_to(root)), p))
    return out


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def scan_files(files):
    hits = []
    for rel, p in files:
        try:
            text = p.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for i, line in enumerate(text.splitlines(), 1):
            for name, rx in RULES:
                if rx.search(line):
                    hits.append((str(p), i, name))
    return hits


def load_state():
    try:
        return json.loads(STATE_FILE.read_text())
    except Exception:
        return {}


def save_state(state):
    LOCAL_ROOT.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n")


def snapshot_files():
    return allowed_files(SNAPSHOT)


def local_files():
    out = {}
    for home in HOMES:
        out[home] = allowed_files(LOCAL_ROOT / home)
    return out


def cmd_status(_args):
    state = load_state().get("hashes", {})
    diffs = 0
    for home in HOMES:
        lroot = LOCAL_ROOT / home
        sroot = SNAPSHOT / home
        names = sorted({rel for rel, _ in allowed_files(lroot)} | {rel for rel, _ in allowed_files(sroot)})
        for rel in names:
            lp, sp = lroot / rel, sroot / rel
            lh = sha256(lp) if lp.is_file() else None
            sh = sha256(sp) if sp.is_file() else None
            key = f"{home}/{rel}"
            if lh != sh:
                diffs += 1
                tag = "local-only" if sh is None else ("repo-only" if lh is None else "differs")
                print(f"DIFF {home} ({HOMES[home]}) {rel}: {tag} (local={str(lh)[:8] if lh else '-'} repo={str(sh)[:8] if sh else '-'})")
    print(f"[bot-memory] status: {diffs} difference(s) between local ~/.orca/bots and factory/bot-memory/")
    if diffs:
        print("  export: local -> repo (then --push)   import: repo -> local")
    return 0


def cmd_check(_args):
    allf = [(f"{home}/{rel}", p) for home, fl in local_files().items() for rel, p in fl]
    allf += [(f"repo/{h}/{rel}", p) for h, rel, p in [(h, r, SNAPSHOT / h / r) for h in HOMES for r, _ in allowed_files(SNAPSHOT / h)]]
    hits = scan_files(allf)
    if hits:
        print(f"[bot-memory] SECRET SCAN FAIL: {len(hits)} hit(s)")
        for path, line, name in hits:
            print(f"  - {path}:{line} ({name})")
        return 1
    print(f"[bot-memory] SECRET SCAN OK: scanned {len(allf)} file(s), no secret patterns found")
    return 0


def cmd_export(args):
    state = load_state()
    hashes = state.get("hashes", {})
    local = local_files()
    # secret scan first (never write secrets into repo)
    hits = scan_files([(f"{h}/{rel}", p) for h, fl in local.items() for rel, p in fl])
    if hits:
        print(f"[bot-memory] export blocked: {len(hits)} secret pattern hit(s) in local bot memory")
        for path, line, name in hits:
            print(f"  - {path}:{line} ({name})")
        return 1

    conflicts = []
    changes = 0
    plan = []  # (home, rel, src, dst, content)
    for home, fl in local.items():
        sroot = SNAPSHOT / home
        lex = {rel for rel, _ in fl}
        rex = {rel for rel, _ in allowed_files(sroot)}
        for rel, lp in fl:
            lh = sha256(lp)
            key = f"{home}/{rel}"
            sp = sroot / rel
            sh = sha256(sp) if sp.is_file() else None
            base = hashes.get(key)
            repo_changed = sh is not None and base is not None and sh != base
            local_changed = lh != base if base is not None else True
            if repo_changed and local_changed and lh != sh:
                conflicts.append(f"{home}/{rel}")
            if lh != sh:
                plan.append((home, rel, lp, sp))
        for rel in sorted(rex - lex):
            sp = sroot / rel
            sh = sha256(sp)
            base = hashes.get(f"{home}/{rel}")
            if base is not None and sh != base:
                conflicts.append(f"{home}/{rel}")
            if base is None:
                plan.append((home, rel, None, sp))

    if conflicts and not args.force:
        print("[bot-memory] export refused: both repo snapshot and local changed since last sync:")
        for c in conflicts:
            print(f"  - {c}")
        print("  Run import first if the other Mac updated memory, or use --force to overwrite repo with local.")
        return 1

    for home, rel, lp, sp in plan:
        if lp is None:
            if sp.exists():
                sp.unlink()
                changes += 1
            continue
        sp.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(lp, sp)
        changes += 1
    new_hashes = {}
    for home, fl in local.items():
        for rel, lp in fl:
            new_hashes[f"{home}/{rel}"] = sha256(lp)
    state["hashes"] = new_hashes
    state["updatedAt"] = int(time.time())
    save_state(state)
    print(f"[bot-memory] export: {changes} file(s) written to factory/bot-memory/ ({len(new_hashes)} tracked files)")
    for home in HOMES:
        n = len([1 for k in new_hashes if k.startswith(home + "/")])
        print(f"  - {home} ({HOMES[home]}): {n} file(s)")
    if args.push:
        if changes == 0 and not subprocess.run(["git", "-C", str(REPO), "status", "--porcelain", "factory/bot-memory"], capture_output=True, text=True).stdout.strip():
            print("[bot-memory] no repo changes to push")
            return 0
        scan = subprocess.run([sys.executable, str(REPO / "factory" / "check-secrets.py"), "--staged"], capture_output=True, text=True)
        subprocess.run(["git", "-C", str(REPO), "add", "factory/bot-memory"], check=True)
        scan = subprocess.run([sys.executable, str(REPO / "factory" / "check-secrets.py"), "--staged"], capture_output=True, text=True)
        if scan.returncode != 0:
            print(scan.stdout)
            print("[bot-memory] push blocked by secret scan; changes left staged for inspection")
            return 1
        r = subprocess.run(["git", "-C", str(REPO), "commit", "-m", "chore(bot-memory): sync persistent bot SOUL/MEMORY snapshot"], capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stdout + r.stderr)
            return r.returncode
        r = subprocess.run(["git", "-C", str(REPO), "push", "origin", "main"], capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stdout + r.stderr)
            return r.returncode
        print("[bot-memory] committed and pushed factory/bot-memory/ to origin/main")
    return 0


def cmd_import(args):
    state = load_state()
    hashes = state.get("hashes", {})
    repo = {h: allowed_files(SNAPSHOT / h) for h in HOMES}
    hits = scan_files([(f"{h}/{rel}", p) for h, fl in repo.items() for rel, p in fl])
    if hits:
        print(f"[bot-memory] import blocked: {len(hits)} secret pattern hit(s) in repo snapshot")
        for path, line, name in hits:
            print(f"  - {path}:{line} ({name})")
        return 1

    conflicts = []
    plan = []
    for home, fl in repo.items():
        lroot = LOCAL_ROOT / home
        for rel, sp in fl:
            lp = lroot / rel
            sh = sha256(sp)
            lh = sha256(lp) if lp.is_file() else None
            key = f"{home}/{rel}"
            base = hashes.get(key)
            repo_changed = base is None or sh != base
            local_changed = lh is not None and base is not None and lh != base
            if repo_changed and local_changed and lh != sh:
                conflicts.append(f"{home}/{rel}")
            if lh != sh:
                plan.append((home, rel, sp, lp))
    if conflicts and not args.force:
        print("[bot-memory] import refused: both local and repo changed since last sync:")
        for c in conflicts:
            print(f"  - {c}")
        print("  Run export --push first if this Mac made newer changes, or use --force to overwrite local.")
        return 1

    if args.dry_run:
        for home, rel, sp, lp in plan:
            print(f"  would import factory/bot-memory/{home}/{rel} -> {lp}")
        print(f"[bot-memory] dry-run: {len(plan)} file(s) would be imported")
        return 0

    backup_dir = BACKUP_ROOT / time.strftime("%Y%m%d-%H%M%S")
    for home, rel, sp, lp in plan:
        if lp.is_file():
            b = backup_dir / home / rel
            b.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(lp, b)
        lp.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(sp, lp)
    new_hashes = {}
    for home, fl in repo.items():
        for rel, _ in fl:
            new_hashes[f"{home}/{rel}"] = sha256(SNAPSHOT / home / rel)
    state["hashes"] = new_hashes
    state["updatedAt"] = int(time.time())
    save_state(state)
    print(f"[bot-memory] import: {len(plan)} file(s) imported into ~/.orca/bots/ (backup: {backup_dir})")
    for home in HOMES:
        if not (LOCAL_ROOT / home).is_dir():
            print(f"  NOTE: ~/.orca/bots/{home} ({HOMES[home]}) did not exist; files were created. Make sure this bot exists in Orca on this Mac.")
    return 0


def main():
    ap = argparse.ArgumentParser(description="Sync 7 persistent bots' SOUL/MEMORY between local Orca and git repo")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("status")
    sub.add_parser("check")
    e = sub.add_parser("export")
    e.add_argument("--push", action="store_true", help="commit and push factory/bot-memory after export")
    e.add_argument("--force", action="store_true")
    i = sub.add_parser("import")
    i.add_argument("--dry-run", action="store_true")
    i.add_argument("--force", action="store_true")
    args = ap.parse_args()
    return {"status": cmd_status, "check": cmd_check, "export": cmd_export, "import": cmd_import}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
