#!/usr/bin/env python3
"""Publish staged assets/portfolio/ bundles to each active repo's default branch
and attach runnable binaries (.jar/.exe) to a `portfolio-media` GitHub Release.
"""
import argparse
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "script" / "media_sources.json"
DEFAULT_STAGE = Path("/home/thippeswamy/.gemini/antigravity/brain/37139bb5-8109-488a-af45-312c03fb283d/scratch/staged_media")
OWNER = "thippeswammy"


def run(cmd, cwd=None, check=True):
    return subprocess.run(cmd, cwd=cwd, check=check, capture_output=True, text=True)


def publish_assets(repo: str, branch: str, staged_portfolio_dir: Path, dry_run: bool = False):
    if not staged_portfolio_dir.exists() or not (staged_portfolio_dir / "manifest.json").exists():
        print(f"  [SKIP] {repo}: no staged manifest.json")
        return
    if dry_run:
        files = sorted(p.name for p in staged_portfolio_dir.iterdir())
        print(f"  [DRY] Would push {len(files)} files to {OWNER}/{repo}@{branch}: {files[:5]}...")
        return

    with tempfile.TemporaryDirectory(prefix=f"pub_{repo}_") as td:
        clone_dir = Path(td) / repo
        run(["gh", "repo", "clone", f"{OWNER}/{repo}", str(clone_dir), "--", "--depth", "1", "--branch", branch])
        dst = clone_dir / "assets" / "portfolio"
        if dst.exists():
            shutil.rmtree(dst)
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(staged_portfolio_dir, dst)

        # Ensure assets/portfolio/ is not accidentally captured by repo-wide LFS *.mp4 rules
        ga = clone_dir / ".gitattributes"
        if ga.exists() and "filter=lfs" in ga.read_text(encoding="utf-8", errors="ignore"):
            text = ga.read_text(encoding="utf-8", errors="ignore")
            rule = "assets/portfolio/** -filter -diff -merge\n"
            if "assets/portfolio/**" not in text:
                ga.write_text(text.rstrip() + "\n" + rule, encoding="utf-8")

        run(["git", "add", "-f", "assets/portfolio"], cwd=clone_dir)
        if ga.exists():
            run(["git", "add", ".gitattributes"], cwd=clone_dir)
        diff = run(["git", "diff", "--cached", "--quiet"], cwd=clone_dir, check=False)
        if diff.returncode == 0:
            print(f"  [OK] {repo}: assets/portfolio already up to date")
            return
        run(["git", "commit", "-m", "Add standardized portfolio demo media and manifest"], cwd=clone_dir)
        run(["git", "push", "origin", branch], cwd=clone_dir)
        print(f"  [PUSHED] {OWNER}/{repo}@{branch} ({len(list(dst.iterdir()))} files)")


def publish_runners(repo: str, runner_rel_paths: list[str], runner_root: Path, dry_run: bool = False):
    if not runner_rel_paths:
        return
    abs_paths = [runner_root / rel for rel in runner_rel_paths]
    for p in abs_paths:
        if not p.exists():
            raise FileNotFoundError(f"Missing runner file: {p}")
    if dry_run:
        print(f"  [DRY] Would upload runners to {OWNER}/{repo} release portfolio-media: {[p.name for p in abs_paths]}")
        return

    tag = "portfolio-media"
    chk = run(["gh", "release", "view", tag, "-R", f"{OWNER}/{repo}"], check=False)
    if chk.returncode != 0:
        run([
            "gh", "release", "create", tag,
            "-R", f"{OWNER}/{repo}",
            "--title", "Portfolio Demo Runners",
            "--notes", "Runnable demo binaries (.jar / .exe) linked from the GitHub portfolio.",
        ] + [str(p) for p in abs_paths])
        print(f"  [RELEASE CREATED] {OWNER}/{repo}@{tag} ({len(abs_paths)} assets)")
    else:
        run([
            "gh", "release", "upload", tag,
            "-R", f"{OWNER}/{repo}",
            "--clobber",
        ] + [str(p) for p in abs_paths])
        print(f"  [RELEASE UPDATED] {OWNER}/{repo}@{tag} ({len(abs_paths)} assets)")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--stage-dir", default=str(DEFAULT_STAGE))
    ap.add_argument("--repo", help="Publish only one repo")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--skip-runners", action="store_true")
    args = ap.parse_args()

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    runner_root = Path(cfg["local_runner_root"])
    stage_root = Path(args.stage_dir)
    targets = [args.repo] if args.repo else list(cfg["repos"].keys())

    for repo in targets:
        rcfg = cfg["repos"][repo]
        print(f"=== Publishing {repo} ===")
        if rcfg.get("items"):
            publish_assets(repo, rcfg["branch"], stage_root / repo / "assets" / "portfolio", dry_run=args.dry_run)
        if not args.skip_runners and rcfg.get("runners"):
            publish_runners(repo, rcfg["runners"], runner_root, dry_run=args.dry_run)


if __name__ == "__main__":
    main()
