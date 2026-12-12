#!/usr/bin/env python3
"""Publish staged assets/portfolio/ bundles to each active repo's default branch
and attach runnable binaries (.jar/.exe) and Tier 2 full-HD videos (.mp4) to
the repo's `portfolio-media` GitHub Release.
"""
import argparse
import json
import os
import shutil
import subprocess
import tempfile
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "script" / "media_sources.json"
DEFAULT_STAGE = Path(os.environ.get("PORTFOLIO_STAGE_DIR", str(Path(tempfile.gettempdir()) / "portfolio_staged_media")))
DEFAULT_OWNER = "thippeswammy"
MAX_GIT_ASSET_BYTES = 15_000_000  # hard guard: never commit > 15 MB into assets/portfolio/


def run(cmd, cwd=None, check=True):
    return subprocess.run(cmd, cwd=cwd, check=check, capture_output=True, text=True)


def parse_repo_key(repo_key: str, cfg: dict) -> tuple[str, str]:
    if "/" in repo_key:
        owner, name = repo_key.split("/", 1)
        return owner, name
    return cfg.get("owner", DEFAULT_OWNER), repo_key


def stage_slug(owner: str, repo_name: str) -> str:
    return repo_name if owner == DEFAULT_OWNER else f"{owner}__{repo_name}"


def is_repo_private(owner: str, repo: str) -> bool:
    p = run(["gh", "repo", "view", f"{owner}/{repo}", "--json", "isPrivate"])
    return bool(json.loads(p.stdout).get("isPrivate", False))


def upload_release_assets(owner: str, repo: str, files: list[Path], dry_run: bool = False):
    if not files:
        return
    for p in files:
        if not p.exists():
            raise FileNotFoundError(f"Missing release asset: {p}")
    if dry_run:
        sizes = [f"{p.name} ({p.stat().st_size/1048576:.1f} MB)" for p in files]
        print(f"  [DRY] Would upload {len(files)} asset(s) to {owner}/{repo} release portfolio-media: {sizes}")
        return

    tag = "portfolio-media"
    chk = run(["gh", "release", "view", tag, "-R", f"{owner}/{repo}"], check=False)
    if chk.returncode != 0:
        run([
            "gh", "release", "create", tag,
            "-R", f"{owner}/{repo}",
            "--title", "Portfolio Demo Media & Runners",
            "--notes", "Standardized full-HD demo videos and runnable binaries linked from the portfolio manifest.",
        ] + [str(p) for p in files])
        print(f"  [RELEASE CREATED] {owner}/{repo}@{tag} ({len(files)} assets)")
    else:
        run([
            "gh", "release", "upload", tag,
            "-R", f"{owner}/{repo}",
            "--clobber",
        ] + [str(p) for p in files])
        print(f"  [RELEASE UPDATED] {owner}/{repo}@{tag} ({len(files)} assets)")


def publish_assets(
    owner: str,
    repo: str,
    branch: str,
    staged_portfolio_dir: Path,
    staged_release_dir: Path,
    private_repo: bool,
    dry_run: bool = False,
):
    manifest_src = staged_portfolio_dir / "manifest.json"
    if not staged_portfolio_dir.exists() or not manifest_src.exists():
        print(f"  [SKIP] {owner}/{repo}: no staged manifest.json")
        return

    # Guard: every git-committed file in assets/portfolio/ must stay <= 15 MB
    for p in staged_portfolio_dir.iterdir():
        if p.is_file() and p.stat().st_size > MAX_GIT_ASSET_BYTES:
            raise ValueError(f"Asset exceeds 15 MB git cap: {p} ({p.stat().st_size/1048576:.2f} MB)")

    # Upload any Tier 2 full-HD release videos first so URLs exist before committing manifest
    release_videos = sorted(staged_release_dir.glob("*.mp4")) if staged_release_dir.exists() else []
    if release_videos:
        upload_release_assets(owner, repo, release_videos, dry_run=dry_run)

    # Stamp public `fullUrl` into a working copy of manifest.json (omitted on private repos!)
    manifest = json.loads(manifest_src.read_text(encoding="utf-8"))
    for item in manifest.get("items", []):
        fa = item.get("fullAsset")
        if fa and not private_repo:
            item["fullUrl"] = f"https://github.com/{owner}/{repo}/releases/download/portfolio-media/{urllib.parse.quote(fa)}"
        elif private_repo and "fullUrl" in item:
            item.pop("fullUrl", None)

    if dry_run:
        files = sorted(p.name for p in staged_portfolio_dir.iterdir())
        print(f"  [DRY] Would push {len(files)} files to {owner}/{repo}@{branch} (private={private_repo}): {files}")
        return

    with tempfile.TemporaryDirectory(prefix=f"pub_{repo}_") as td:
        clone_dir = Path(td) / repo
        run(["gh", "repo", "clone", f"{owner}/{repo}", str(clone_dir), "--", "--depth", "1", "--branch", branch])
        dst = clone_dir / "assets" / "portfolio"
        if dst.exists():
            shutil.rmtree(dst)
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(staged_portfolio_dir, dst)
        (dst / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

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
            print(f"  [OK] {owner}/{repo}: assets/portfolio already up to date")
            return
        run(["git", "commit", "-m", "Add standardized portfolio demo media and manifest"], cwd=clone_dir)
        push = run(["git", "push", "origin", branch], cwd=clone_dir, check=False)
        if push.returncode != 0:
            # Fallback to HTTPS with gh git-credential
            run([
                "git", "-c", "credential.helper=!gh auth git-credential",
                "push", f"https://github.com/{owner}/{repo}.git", branch,
            ], cwd=clone_dir)
        print(f"  [PUSHED] {owner}/{repo}@{branch} ({len(list(dst.iterdir()))} files)")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--stage-dir", default=str(DEFAULT_STAGE))
    ap.add_argument("--repo", action="append", help="Publish only specified repo key(s); repeatable")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--skip-runners", action="store_true")
    args = ap.parse_args()

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    runner_root = Path(cfg["local_runner_root"])
    stage_root = Path(args.stage_dir)
    targets = args.repo if args.repo else list(cfg["repos"].keys())

    for repo_key in targets:
        rcfg = cfg["repos"][repo_key]
        owner, repo_name = parse_repo_key(repo_key, rcfg)
        slug = stage_slug(owner, repo_name)
        priv = is_repo_private(owner, repo_name)
        print(f"=== Publishing {owner}/{repo_name} (private={priv}) ===")
        if rcfg.get("items"):
            publish_assets(
                owner, repo_name, rcfg["branch"],
                stage_root / slug / "assets" / "portfolio",
                stage_root / slug / "release_videos",
                private_repo=priv,
                dry_run=args.dry_run,
            )
        if not args.skip_runners and rcfg.get("runners"):
            runner_files = [runner_root / rel for rel in rcfg["runners"]]
            upload_release_assets(owner, repo_name, runner_files, dry_run=args.dry_run)


if __name__ == "__main__":
    main()
