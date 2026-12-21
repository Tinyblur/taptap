#!/usr/bin/env python3
"""Sync the 7 persistent bots' SOUL/MEMORY between local Orca and the git repo.

Orca stores bot identity in ~/.orca/bots/<home> on each machine; those files are
not in git and do not sync automatically between Macs. This script keeps a
sanitized snapshot in factory/bot-memory/<home>/ and can decide automatically
which direction (import / export / none / conflict) is needed.

Usage:
  python3 factory/bot-memory-sync.py auto [--pull] [--no-push] [--dry-run]
  python3 factory/bot-memory-sync.py status
  python3 factory/bot-memory-sync.py check
  python3 factory/bot-memory-sync.py export [--push] [--force]
  python3 factory/bot-memory-sync.py import [--dry-run] [--force]

`auto` is meant to run at the start of every task/session: it compares local
~/.orca/bots, repo snapshot factory/bot-memory/, and this machine's last-sync
base (~/.orca/bots/.memory-sync-state.json):
  - repo newer only -> import (backup local first)
  - local newer only -> export + commit/push (unless --no-push)
  - both changed for same file -> refuse (conflict), never silently overwrite
  - already equal -> no-op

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


def sha256(path: Path):
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()
    except OSError:
        return None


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


def compute_actions(force=False):
    """Return list of dicts: home, rel, key, lp, sp, lh, rh, bh, action.
    action in none / import / export / conflict.
    force=True treats every non-equal file as export (local wins).
    """
    hashes = load_state().get("hashes", {})
    actions = []
    for home in HOMES:
        lroot = LOCAL_ROOT / home
        sroot = SNAPSHOT / home
        lmap = {rel: p for rel, p in allowed_files(lroot)}
        smap = {rel: p for rel, p in allowed_files(sroot)}
        for rel in sorted(set(lmap) | set(smap)):
            lp, sp = lmap.get(rel), smap.get(rel)
            lh = sha256(lp) if lp else None
            rh = sha256(sp) if sp else None
            key = f"{home}/{rel}"
            bh = hashes.get(key)
            if lh == rh:
                action = "none"
            else:
                local_changed = (lh != bh) if bh is not None else (lh is not None)
                repo_changed = (rh != bh) if bh is not None else (rh is not None)
                if force:
                    action = "export"
                elif local_changed and repo_changed:
                    action = "conflict"
                elif repo_changed and not local_changed:
                    action = "import"
                elif local_changed and not repo_changed:
                    action = "export"
                else:
                    # neither changed vs base but sides differ (should be rare) -> conflict
                    action = "conflict"
            actions.append(dict(home=home, rel=rel, key=key, lp=lp, sp=sp, lh=lh, rh=rh, bh=bh, action=action))
    return actions


def new_state_for(actions, updated):
    state = load_state()
    old_hashes = dict(state.get("hashes", {}))
    hashes = dict(old_hashes)
    for a in actions:
        if a["key"] in updated:
            if updated[a["key"]] is None:
                hashes.pop(a["key"], None)
            else:
                hashes[a["key"]] = updated[a["key"]]
    if hashes == old_hashes:
        return
    state["hashes"] = hashes
    state["updatedAt"] = int(time.time())
    save_state(state)


def backup_local(actions, only=None):
    targets = [a for a in actions if (only is None or a["action"] in only) and a["lp"] and a["lp"].is_file()]
    if not targets:
        return None
    bdir = BACKUP_ROOT / time.strftime("%Y%m%d-%H%M%S")
    for a in targets:
        b = bdir / a["home"] / a["rel"]
        b.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(a["lp"], b)
    return bdir


def apply_import(actions, force=False, dry_run=False):
    if force:
        selected = [a for a in actions if a["action"] in ("import", "conflict", "export")]
    else:
        selected = [a for a in actions if a["action"] == "import"]
    if not selected:
        return 0, None
    if dry_run:
        for a in selected:
            print(f"  would import factory/bot-memory/{a['home']}/{a['rel']} -> {LOCAL_ROOT / a['home'] / a['rel']}")
        return len(selected), None
    bdir = backup_local(selected)
    updated = {}
    for a in selected:
        src = SNAPSHOT / a["home"] / a["rel"]
        dst = LOCAL_ROOT / a["home"] / a["rel"]
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        updated[a["key"]] = a["rh"]
    new_state_for(actions, updated)
    return len(selected), bdir


def apply_export(actions, force=False, push=False, dry_run=False):
    if force:
        selected = [a for a in actions if a["action"] in ("export", "conflict", "import")]
    else:
        selected = [a for a in actions if a["action"] == "export"]
    if not selected:
        return 0, 0
    if dry_run:
        for a in selected:
            src = LOCAL_ROOT / a["home"] / a["rel"]
            if not src.is_file():
                print(f"  would delete factory/bot-memory/{a['home']}/{a['rel']} (deleted locally)")
            else:
                print(f"  would export {src} -> factory/bot-memory/{a['home']}/{a['rel']}")
        return len(selected), 0
    hits = scan_files([(f"{a['home']}/{a['rel']}", LOCAL_ROOT / a["home"] / a["rel"]) for a in selected if (LOCAL_ROOT / a["home"] / a["rel"]).is_file()])
    if hits:
        print(f"[bot-memory] export blocked: {len(hits)} secret pattern hit(s) in local bot memory")
        for path, line, name in hits:
            print(f"  - {path}:{line} ({name})")
        sys.exit(1)
    updated = {}
    for a in selected:
        src = LOCAL_ROOT / a["home"] / a["rel"]
        sp = SNAPSHOT / a["home"] / a["rel"]
        if not src.is_file():
            if sp.exists():
                sp.unlink()
            updated[a["key"]] = None
        else:
            sp.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, sp)
            updated[a["key"]] = a["lh"]
    new_state_for(actions, updated)
    print(f"[bot-memory] export: {len(selected)} file(s) written to factory/bot-memory/")
    rc = 0
    if push:
        rc = push_snapshot()
    return len(selected), rc


def push_snapshot():
    if not subprocess.run(["git", "-C", str(REPO), "status", "--porcelain", "factory/bot-memory"], capture_output=True, text=True).stdout.strip():
        print("[bot-memory] no repo changes to push")
        return 0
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


def cmd_status(_args):
    acts = compute_actions()
    diffs = [a for a in acts if a["action"] != "none"]
    for a in diffs:
        label = {"import": "repo newer -> import", "export": "local newer -> export", "conflict": "CONFLICT (both changed)"}[a["action"]]
        print(f"{a['home']} ({HOMES[a['home']]}) {a['rel']}: {label}")
    print(f"[bot-memory] status: {len(diffs)} file(s) differ between ~/.orca/bots and factory/bot-memory/")
    return 0


def cmd_check(_args):
    files = []
    for home in HOMES:
        files += [(f"local/{home}/{rel}", p) for rel, p in allowed_files(LOCAL_ROOT / home)]
        files += [(f"repo/{home}/{rel}", p) for rel, p in allowed_files(SNAPSHOT / home)]
    hits = scan_files(files)
    if hits:
        print(f"[bot-memory] SECRET SCAN FAIL: {len(hits)} hit(s)")
        for path, line, name in hits:
            print(f"  - {path}:{line} ({name})")
        return 1
    print(f"[bot-memory] SECRET SCAN OK: scanned {len(files)} file(s), no secret patterns found")
    return 0


def cmd_export(args):
    acts = compute_actions()
    conflicts = [a for a in acts if a["action"] == "conflict"]
    imports = [a for a in acts if a["action"] == "import"]
    if conflicts and not args.force:
        print("[bot-memory] export refused: both repo snapshot and local changed since last sync:")
        for a in conflicts:
            print(f"  - {a['home']}/{a['rel']}")
        print("  Run import first if the other Mac updated memory, or use --force to overwrite repo with local.")
        return 1
    if imports and not args.force:
        print("[bot-memory] export refused: repo snapshot is newer for:")
        for a in imports:
            print(f"  - {a['home']}/{a['rel']}")
        print("  Run import first (or use --force to overwrite repo with local).")
        return 1
    n, rc = apply_export(acts, force=args.force, push=args.push)
    if n == 0:
        print("[bot-memory] export: nothing to export")
    return rc


def cmd_import(args):
    acts = compute_actions()
    conflicts = [a for a in acts if a["action"] == "conflict"]
    exports = [a for a in acts if a["action"] == "export"]
    if conflicts and not args.force:
        print("[bot-memory] import refused: both local and repo changed since last sync:")
        for a in conflicts:
            print(f"  - {a['home']}/{a['rel']}")
        print("  Run export --push first if this Mac made newer changes, or use --force to overwrite local.")
        return 1
    if exports and not args.force:
        print("[bot-memory] import refused: local has newer unsynced files:")
        for a in exports:
            print(f"  - {a['home']}/{a['rel']}")
        print("  Run export --push first (or use --force to overwrite local with repo).")
        return 1
    n, bdir = apply_import(acts, force=args.force, dry_run=args.dry_run)
    if args.dry_run:
        print(f"[bot-memory] dry-run: {n} file(s) would be imported")
    elif n == 0:
        print("[bot-memory] import: already up to date")
    else:
        print(f"[bot-memory] import: {n} file(s) imported into ~/.orca/bots/ (backup: {bdir})")
        for home in HOMES:
            if not (LOCAL_ROOT / home).is_dir():
                print(f"  NOTE: ~/.orca/bots/{home} ({HOMES[home]}) was missing; files created — make sure this bot exists in Orca on this Mac.")
    return 0


def cmd_auto(args):
    if args.pull:
        r = subprocess.run(["git", "-C", str(REPO), "pull", "--ff-only", "--quiet"], capture_output=True, text=True)
        if r.returncode != 0:
            print(f"[bot-memory] WARN: git pull --ff-only failed: {(r.stderr or r.stdout).strip()[:240]}")
    acts = compute_actions(force=False)
    conflicts = [a for a in acts if a["action"] == "conflict"]
    imports = [a for a in acts if a["action"] == "import"]
    exports = [a for a in acts if a["action"] == "export"]
    if conflicts:
        print("[bot-memory] AUTO: conflict detected (both local and repo changed since last sync):")
        for a in conflicts:
            print(f"  - {a['home']}/{a['rel']}")
        print("  Not overwriting anything. Resolve with explicit import/export (or --force on the winning side).")
        return 2
    if not imports and not exports:
        # establish/refresh base for equal files (first run on fresh machine)
        updated = {a["key"]: a["lh"] for a in acts if a["action"] == "none"}
        if updated:
            new_state_for(acts, updated)
        print("[bot-memory] AUTO: in sync (no import/export needed)")
        return 0
    if args.dry_run:
        print(f"[bot-memory] AUTO dry-run: {len(imports)} import, {len(exports)} export")
        for a in imports:
            print(f"  import: factory/bot-memory/{a['home']}/{a['rel']} -> local")
        for a in exports:
            print(f"  export: local -> factory/bot-memory/{a['home']}/{a['rel']}")
        return 0
    if imports:
        n, bdir = apply_import(imports)
        print(f"[bot-memory] AUTO: imported {n} file(s) from repo (backup: {bdir})")
    if exports:
        n, rc = apply_export(exports, push=not args.no_push)
        if rc != 0:
            return rc
    print("[bot-memory] AUTO: sync complete")
    return 0


def main():
    ap = argparse.ArgumentParser(description="Sync 7 persistent bots' SOUL/MEMORY between local Orca and git repo")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("status")
    sub.add_parser("check")
    e = sub.add_parser("export")
    e.add_argument("--push", action="store_true")
    e.add_argument("--force", action="store_true")
    i = sub.add_parser("import")
    i.add_argument("--dry-run", action="store_true")
    i.add_argument("--force", action="store_true")
    a = sub.add_parser("auto")
    a.add_argument("--pull", action="store_true", help="try git pull --ff-only before checking")
    a.add_argument("--no-push", action="store_true", help="export snapshot but do not commit/push")
    a.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    return {"status": cmd_status, "check": cmd_check, "export": cmd_export, "import": cmd_import, "auto": cmd_auto}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
