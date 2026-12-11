#!/usr/bin/env python3
"""Build-time GitHub API sync for thippeswammy.github.io.

Uses PORTFOLIO_SYNC_TOKEN (GitHub Actions Secret) or GITHUB_TOKEN / `gh auth token` locally.
Never embeds any token into the generated site!

Privacy rule:
  - Private repositories have demos DISABLED by default.
  - A private repo's `assets/portfolio/` media is synced ONLY when its entry in
    data/portfolio.json explicitly sets `"showDemo": true`.
"""
import argparse
import base64
import datetime
import json
import os
import re
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORTFOLIO_PATH = ROOT / "data" / "portfolio.json"
DEFAULT_OUT_JSON = ROOT / "data" / "github_live.json"
DEFAULT_MEDIA_OUT = ROOT / "media"
OWNER = "thippeswammy"


def get_token() -> str:
    for env_key in ("PORTFOLIO_SYNC_TOKEN", "GITHUB_TOKEN", "GH_TOKEN"):
        val = os.environ.get(env_key, "").strip()
        if val:
            return val
    try:
        p = subprocess.run(["gh", "auth", "token"], check=True, capture_output=True, text=True)
        return p.stdout.strip()
    except Exception:
        return ""


def api_get(path: str, token: str, raw: bool = False):
    url = path if path.startswith("http") else f"https://api.github.com/{path.lstrip('/')}"
    headers = {
        "User-Agent": "thippeswammy-portfolio-sync",
        "Accept": "application/vnd.github.raw+json" if raw else "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = resp.read()
            return data if raw else json.loads(data.decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code in (404, 403):
            return None
        raise


def extract_repo_from_url(url: str) -> str | None:
    if not url:
        return None
    m = re.match(r"https?://github\.com/thippeswammy/([^/?#]+)", url)
    return m.group(1) if m else None


def collect_repos(portfolio: dict) -> tuple[set[str], set[str]]:
    """Return (all_repos, opted_in_private_demo_repos)."""
    repos: set[str] = set()
    opted_in: set[str] = set()

    def register(name: str | None, show_demo: bool = False):
        if not name:
            return
        repos.add(name)
        if show_demo:
            opted_in.add(name)

    for part in portfolio.get("parts", []):
        for f in part.get("featured", []):
            sd = bool(f.get("showDemo") is True)
            register(f.get("repo"), sd)
            for r in f.get("repos", []) + f.get("mediaRepos", []):
                register(r, sd)
            for l in f.get("links", []):
                register(extract_repo_from_url(l.get("url", "")), sd)
        for g in part.get("groups", []):
            for it in g.get("items", []):
                sd = bool(it.get("showDemo") is True)
                rname = extract_repo_from_url(it.get("url", "")) or it.get("repo") or (it.get("name") if " " not in it.get("name", "") else None)
                register(rname, sd)
                for r in it.get("mediaRepos", []):
                    register(r, sd)
                for a in it.get("also", []):
                    aname = extract_repo_from_url(a.get("url", "")) or a.get("repo") or (a.get("name") if " " not in a.get("name", "") else None)
                    register(aname, bool(a.get("showDemo") is True))

    for g in portfolio.get("more_work", {}).get("groups", []):
        for it in g.get("items", []):
            sd = bool(it.get("showDemo") is True)
            rname = extract_repo_from_url(it.get("url", "")) or it.get("repo") or (it.get("name") if " " not in it.get("name", "") else None)
            register(rname, sd)
            for r in it.get("mediaRepos", []):
                register(r, sd)
            for r in it.get("runnerRepos", []):
                register(r, sd)
            for a in it.get("also", []):
                aname = extract_repo_from_url(a.get("url", "")) or a.get("repo") or (a.get("name") if " " not in a.get("name", "") else None)
                register(aname, bool(a.get("showDemo") is True))

    return repos, opted_in


def resolve_raw_url(repo: str, branch: str, filename: str) -> str:
    return f"https://raw.githubusercontent.com/{OWNER}/{repo}/{branch}/assets/portfolio/{urllib.parse.quote(filename)}"


def sync_private_file(repo: str, branch: str, filename: str, token: str, media_out: Path) -> str | None:
    raw = api_get(f"repos/{OWNER}/{repo}/contents/assets/portfolio/{urllib.parse.quote(filename)}?ref={branch}", token, raw=True)
    if raw is None:
        return None
    dest = media_out / "private" / repo / filename
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(raw)
    return f"media/private/{repo}/{urllib.parse.quote(filename)}"


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--portfolio", default=str(PORTFOLIO_PATH))
    ap.add_argument("--out", default=str(DEFAULT_OUT_JSON))
    ap.add_argument("--media-out", default=str(DEFAULT_MEDIA_OUT))
    args = ap.parse_args()

    token = get_token()
    portfolio = json.loads(Path(args.portfolio).read_text(encoding="utf-8"))
    all_repos, opted_in_private = collect_repos(portfolio)
    media_out = Path(args.media_out)

    result = {
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "owner": OWNER,
        "repos": {},
    }

    for repo in sorted(all_repos, key=str.lower):
        info = api_get(f"repos/{OWNER}/{repo}", token)
        if not info:
            print(f"  [MISS] {repo}: not accessible or not found")
            continue

        is_private = bool(info.get("private", False))
        branch = info.get("default_branch") or "master"
        entry = {
            "name": info["name"],
            "private": is_private,
            "archived": bool(info.get("archived", False)),
            "stars": int(info.get("stargazers_count", 0)),
            "language": info.get("language") or "",
            "pushedAt": (info.get("pushed_at") or "")[:10],
            "defaultBranch": branch,
            "htmlUrl": "" if is_private else info.get("html_url", ""),
            "homepage": "" if is_private else (info.get("homepage") or ""),
            "demos": [],
            "runners": [],
        }

        # Runners from portfolio-media release (public repos only unless private showDemo opted in)
        if not is_private or repo in opted_in_private:
            rel = api_get(f"repos/{OWNER}/{repo}/releases/tags/portfolio-media", token)
            if rel and not is_private:
                for asset in rel.get("assets", []):
                    name = asset.get("name", "")
                    if name.lower().endswith((".jar", ".exe", ".apk", ".zip")):
                        entry["runners"].append({
                            "name": name,
                            "url": asset.get("browser_download_url", ""),
                            "size": int(asset.get("size", 0)),
                            "ext": Path(name).suffix.lower().lstrip("."),
                        })

        # Private repo privacy gate: disabled by default unless explicitly opted in
        if is_private and repo not in opted_in_private:
            entry["demoHiddenByDefault"] = True
            result["repos"][repo] = entry
            print(f"  [PRIV] {repo}: metadata only (demos disabled by default)")
            continue

        # Fetch assets/portfolio/manifest.json
        m_obj = api_get(f"repos/{OWNER}/{repo}/contents/assets/portfolio/manifest.json?ref={branch}", token)
        if m_obj and m_obj.get("content"):
            try:
                manifest = json.loads(base64.b64decode(m_obj["content"]).decode("utf-8"))
            except Exception as e:
                print(f"  [WARN] {repo}: invalid manifest.json ({e})")
                manifest = {}

            for item in manifest.get("items", []):
                kind = item.get("type", "image")
                if is_private:
                    src = sync_private_file(repo, branch, item["src"], token, media_out) if item.get("src") else None
                    poster = sync_private_file(repo, branch, item["poster"], token, media_out) if item.get("poster") else None
                else:
                    src = item.get("url") or (resolve_raw_url(repo, branch, item["src"]) if item.get("src") else None)
                    poster = item.get("posterUrl") or (resolve_raw_url(repo, branch, item["poster"]) if item.get("poster") else None)
                if not src:
                    continue
                demo = {
                    "type": kind,
                    "src": src,
                    "title": item.get("title") or repo,
                    "repo": repo,
                }
                if poster:
                    demo["poster"] = poster
                for k in ("width", "height", "duration", "hasAudio", "fit"):
                    if k in item:
                        demo[k] = item[k]
                entry["demos"].append(demo)

        result["repos"][repo] = entry
        print(f"  [SYNC] {repo:28s} | demos={len(entry['demos']):2d} | runners={len(entry['runners'])} | stars={entry['stars']} | {entry['language']}")

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {out_path} ({len(result['repos'])} repos)")


if __name__ == "__main__":
    main()
