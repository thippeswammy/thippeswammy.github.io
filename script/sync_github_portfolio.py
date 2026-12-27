#!/usr/bin/env python3
"""Build-time GitHub API sync for thippeswammy.github.io.

Uses PORTFOLIO_SYNC_TOKEN (GitHub Actions Secret) or GITHUB_TOKEN / `gh auth token` locally.
Never embeds any token into the generated site!

Unified Manifest Support (schemaVersion 1 & 2):
  - `url`      -> absolute URL as-is
  - `repoPath` -> relative to repo root (zero duplication!)
  - `src`      -> relative to `assets/portfolio/`
  - `fullUrl` / `fullAsset` -> Tier 2 full 1x HD video on `portfolio-media` Release

Privacy rule:
  - Private repositories have demos DISABLED by default.
  - A private repo's media (both Tier 1 assets/portfolio & Tier 2 Release `fullAsset` <= 100 MB)
    is mirrored server-side to same-origin `media/private/<slug>/` ONLY when its entry in
    data/portfolio.json explicitly sets `"showDemo": true`.
"""
import argparse
import base64
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORTFOLIO_PATH = ROOT / "data" / "portfolio.json"
DEFAULT_OUT_JSON = ROOT / "data" / "github_live.json"
DEFAULT_MEDIA_OUT = ROOT / "media"
DEFAULT_OWNER = "thippeswammy"
ALLOWED_OWNERS = {"thippeswammy", "GITAM-MURTI-SDVLab"}
MAX_PRIVATE_MIRROR_BYTES = 100_000_000  # stay well under GitHub Pages 1 GB artifact quota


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


class RateLimited(Exception):
    pass


def api_get(path: str, token: str, raw: bool = False, accept: str | None = None, retries: int = 3):
    url = path if path.startswith("http") else f"https://api.github.com/{path.lstrip('/')}"
    headers = {
        "User-Agent": "thippeswammy-portfolio-sync",
        "Accept": accept or ("application/vnd.github.raw+json" if raw else "application/vnd.github+json"),
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = resp.read()
                return data if (raw or accept == "application/octet-stream") else json.loads(data.decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 403 and e.headers.get("X-RateLimit-Remaining") == "0":
                raise RateLimited(f"GitHub API rate limit exhausted fetching {url}")
            if e.code == 403:
                return None
            if e.code >= 500 and attempt < retries - 1:
                time.sleep(2 ** attempt)
                continue
            raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt < retries - 1:
                time.sleep(2 ** attempt)
                continue
            raise


def split_owner_repo(repo_key: str) -> tuple[str, str]:
    if "/" in repo_key:
        owner, name = repo_key.split("/", 1)
        return owner, name
    return DEFAULT_OWNER, repo_key


def extract_repo_from_url(url: str) -> str | None:
    if not url:
        return None
    m = re.match(r"https?://github\.com/([^/?#]+)/([^/?#]+)", url)
    if not m:
        return None
    owner, repo = m.group(1), m.group(2)
    if owner not in ALLOWED_OWNERS:
        return None
    return repo if owner == DEFAULT_OWNER else f"{owner}/{repo}"


def is_project_visible(obj: dict) -> bool:
    """Top-level visibility gate: returns False when showProject is disabled (or legacy hidden=True)."""
    if not obj:
        return False
    if obj.get("showProject") is False or obj.get("hidden") is True:
        return False
    vis = obj.get("visibility")
    if isinstance(vis, dict) and vis.get("showProject") is False:
        return False
    return True


def is_demo_opted_in(obj: dict, parent_visible: bool = True) -> bool:
    """Hierarchical demo gate: child showDemo only applies when the project itself is visible."""
    if not parent_visible or not is_project_visible(obj):
        return False
    vis = obj.get("visibility")
    if isinstance(vis, dict) and isinstance(vis.get("showDemo"), bool):
        return vis["showDemo"]
    return obj.get("showDemo") is True


def is_demo_allowed(obj: dict, parent_visible: bool = True) -> bool:
    """Return True when media/demos are permitted for this visible project (respecting showDemo=False on public repos too)."""
    if not parent_visible or not is_project_visible(obj):
        return False
    vis = obj.get("visibility")
    sd = vis.get("showDemo") if (isinstance(vis, dict) and isinstance(vis.get("showDemo"), bool)) else obj.get("showDemo")
    if sd is False:
        return False
    is_priv = bool(obj.get("private") or (isinstance(obj.get("status"), dict) and obj["status"].get("kind") == "private"))
    if is_priv and sd is not True:
        return False
    return True


def collect_repos(portfolio: dict) -> tuple[set[str], set[str], set[str]]:
    """Return (visible_repo_keys, opted_in_private_demo_repo_keys, demo_allowed_repo_keys)."""
    repos: set[str] = set()
    opted_in: set[str] = set()
    demo_allowed: set[str] = set()

    def register(name: str | None, show_demo_priv: bool = False, allow_demo: bool = True):
        if not name:
            return
        repos.add(name)
        if show_demo_priv:
            opted_in.add(name)
        if allow_demo:
            demo_allowed.add(name)

    for part in portfolio.get("parts", []):
        for f in part.get("featured", []):
            if not is_project_visible(f):
                continue
            sd = is_demo_opted_in(f)
            ad = is_demo_allowed(f)
            register(f.get("repo"), sd, ad)
            for r in f.get("repos", []) + f.get("mediaRepos", []) + f.get("runnerRepos", []):
                register(r, sd, ad)
            for l in f.get("links", []):
                register(extract_repo_from_url(l.get("url", "")), sd, ad)
        for g in part.get("groups", []):
            for it in g.get("items", []):
                if not is_project_visible(it):
                    continue
                sd = is_demo_opted_in(it)
                ad = is_demo_allowed(it)
                rname = extract_repo_from_url(it.get("url", "")) or it.get("repo") or (it.get("name") if " " not in it.get("name", "") else None)
                register(rname, sd, ad)
                for r in it.get("mediaRepos", []) + it.get("runnerRepos", []):
                    register(r, sd, ad)
                for sec in it.get("repoSections", []):
                    register(extract_repo_from_url(sec.get("url", "")), sd, ad)
                for a in it.get("also", []):
                    if not is_project_visible(a):
                        continue
                    aname = extract_repo_from_url(a.get("url", "")) or a.get("repo") or (a.get("name") if " " not in a.get("name", "") else None)
                    register(aname, is_demo_opted_in(a, parent_visible=True), is_demo_allowed(a, parent_visible=True))

    for g in portfolio.get("more_work", {}).get("groups", []):
        for it in g.get("items", []):
            if not is_project_visible(it):
                continue
            sd = is_demo_opted_in(it)
            ad = is_demo_allowed(it)
            rname = extract_repo_from_url(it.get("url", "")) or it.get("repo") or (it.get("name") if " " not in it.get("name", "") else None)
            register(rname, sd, ad)
            for r in it.get("mediaRepos", []):
                register(r, sd, ad)
            for r in it.get("runnerRepos", []):
                register(r, sd, ad)
            for a in it.get("also", []):
                if not is_project_visible(a):
                    continue
                aname = extract_repo_from_url(a.get("url", "")) or a.get("repo") or (a.get("name") if " " not in a.get("name", "") else None)
                register(aname, is_demo_opted_in(a, parent_visible=True), is_demo_allowed(a, parent_visible=True))

    return repos, opted_in, demo_allowed


def resolve_raw_url(owner: str, repo: str, branch: str, rel_path: str) -> str:
    return f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{urllib.parse.quote(rel_path.lstrip('/'))}"


def sync_private_repo_file(owner: str, repo: str, branch: str, rel_path: str, token: str, media_out: Path) -> str | None:
    raw = api_get(f"repos/{owner}/{repo}/contents/{urllib.parse.quote(rel_path.lstrip('/'))}?ref={branch}", token, raw=True)
    if raw is None:
        return None
    slug = repo if owner == DEFAULT_OWNER else f"{owner}__{repo}"
    fname = Path(rel_path).name
    dest = media_out / "private" / slug / fname
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(raw)
    return f"media/private/{slug}/{urllib.parse.quote(fname)}"


def sync_private_release_asset(owner: str, repo: str, rel_obj: dict | None, asset_name: str, token: str, media_out: Path) -> str | None:
    if not rel_obj or not asset_name:
        return None
    asset = next((a for a in rel_obj.get("assets", []) if a.get("name") == asset_name), None)
    if not asset or int(asset.get("size", 0)) > MAX_PRIVATE_MIRROR_BYTES:
        return None

    class _NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None

    api_url = f"https://api.github.com/repos/{owner}/{repo}/releases/assets/{asset['id']}"
    headers = {
        "User-Agent": "thippeswammy-portfolio-sync",
        "Accept": "application/octet-stream",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    opener = urllib.request.build_opener(_NoRedirect)
    req = urllib.request.Request(api_url, headers=headers)
    signed_url = None
    try:
        with opener.open(req, timeout=30) as resp:
            raw = resp.read()
    except urllib.error.HTTPError as e:
        if e.code in (301, 302, 303, 307, 308) and e.headers.get("Location"):
            signed_url = e.headers["Location"]
            raw = None
        else:
            return None

    if signed_url:
        # Download signed CDN URL without forwarding the GitHub Bearer token
        cdn_req = urllib.request.Request(signed_url, headers={"User-Agent": "thippeswammy-portfolio-sync"})
        with urllib.request.urlopen(cdn_req, timeout=120) as resp:
            raw = resp.read()
    if not raw:
        return None
    slug = repo if owner == DEFAULT_OWNER else f"{owner}__{repo}"
    dest = media_out / "private" / slug / asset_name
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(raw)
    return f"media/private/{slug}/{urllib.parse.quote(asset_name)}"


LEVEL_MAP = {
    "NONE": "0",
    "FIRST_QUARTILE": "1",
    "SECOND_QUARTILE": "2",
    "THIRD_QUARTILE": "3",
    "FOURTH_QUARTILE": "4",
}


def _pack_calendar_days(total: int, raw_days: list[dict]) -> dict | None:
    by_date: dict[str, tuple[int, str]] = {}
    for d in raw_days:
        dt = d.get("date")
        if not dt:
            continue
        cnt = int(d.get("contributionCount", d.get("count", 0)) or 0)
        raw_lvl = d.get("contributionLevel", d.get("level", 0))
        lvl = LEVEL_MAP.get(str(raw_lvl), str(raw_lvl) if str(raw_lvl) in "01234" else "0")
        by_date[dt] = (cnt, lvl)
    if not by_date:
        return None
    start_s = min(by_date)
    end_s = max(by_date)
    cur = datetime.date.fromisoformat(start_s)
    end_d = datetime.date.fromisoformat(end_s)
    counts: list[int] = []
    levels: list[str] = []
    while cur <= end_d:
        cnt, lvl = by_date.get(cur.isoformat(), (0, "0"))
        counts.append(cnt)
        levels.append(lvl)
        cur += datetime.timedelta(days=1)
    return {
        "total": int(total),
        "from": start_s,
        "to": end_s,
        "counts": ",".join(str(c) for c in counts),
        "levels": "".join(levels),
    }


def sync_contributions(owner: str, token: str, prev_contribs: dict | None = None) -> dict | None:
    """Sync rolling last-year + per-year contribution calendars dynamically (no hardcoded years)."""
    now = datetime.datetime.now(datetime.timezone.utc)
    cur_year = now.year

    if token:
        # Step 1: Discover active contributionYears dynamically from GitHub GraphQL
        yr_query = "query($login: String!) { user(login: $login) { contributionsCollection { contributionYears } } }"
        years: list[int] = []
        try:
            yr_req = urllib.request.Request(
                "https://api.github.com/graphql",
                data=json.dumps({"query": yr_query, "variables": {"login": owner}}).encode("utf-8"),
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                    "User-Agent": "thippeswammy-portfolio-sync",
                },
            )
            with urllib.request.urlopen(yr_req, timeout=30) as resp:
                yr_payload = json.loads(resp.read().decode("utf-8"))
            raw_years = (((yr_payload.get("data") or {}).get("user") or {}).get("contributionsCollection") or {}).get("contributionYears") or []
            years = sorted({int(y) for y in raw_years} | {cur_year})
        except Exception as e:
            print(f"  [WARN] Could not query contributionYears ({e})")

        if years:
            fields = [
                "lastYear: contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount contributionLevel } } } }"
            ]
            for y in years:
                f_iso = f"{y}-01-01T00:00:00Z"
                t_iso = now.strftime("%Y-%m-%dT23:59:59Z") if y == cur_year else f"{y}-12-31T23:59:59Z"
                fields.append(
                    f'y{y}: contributionsCollection(from: "{f_iso}", to: "{t_iso}") {{ contributionCalendar {{ totalContributions weeks {{ contributionDays {{ date contributionCount contributionLevel }} }} }} }}'
                )
            query = "query($login: String!) { user(login: $login) {\n" + "\n".join(fields) + "\n} }"
            req = urllib.request.Request(
                "https://api.github.com/graphql",
                data=json.dumps({"query": query, "variables": {"login": owner}}).encode("utf-8"),
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                    "User-Agent": "thippeswammy-portfolio-sync",
                },
            )
            try:
                with urllib.request.urlopen(req, timeout=45) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                user_node = (payload.get("data") or {}).get("user") or {}
                if user_node:
                    def extract(node: dict) -> dict | None:
                        cal = (node or {}).get("contributionCalendar") or {}
                        flat = [d for w in cal.get("weeks", []) for d in w.get("contributionDays", [])]
                        return _pack_calendar_days(int(cal.get("totalContributions", 0)), flat)

                    last_packed = extract(user_node.get("lastYear"))
                    years_packed = {}
                    for y in years:
                        yp = extract(user_node.get(f"y{y}"))
                        if yp:
                            years_packed[str(y)] = yp
                    if last_packed and years_packed:
                        print(f"  [CONTRIB] GraphQL synced lastYear={last_packed['total']} across {len(years_packed)} dynamic years ({min(years)}-{max(years)})")
                        return {
                            "lastYear": last_packed,
                            "years": years_packed,
                        }
            except Exception as e:
                print(f"  [WARN] GraphQL contributions sync failed ({e}); falling back")

    # Public unauthenticated fallback via jogruber API (discovers all years dynamically from response)
    try:
        url = f"https://github-contributions-api.jogruber.de/v4/{owner}"
        req = urllib.request.Request(url, headers={"User-Agent": "thippeswammy-portfolio-sync"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            pub = json.loads(resp.read().decode("utf-8"))
        all_days = pub.get("contributions") or []
        totals = pub.get("total") or {}
        today_s = now.strftime("%Y-%m-%d")
        past_days = sorted([d for d in all_days if d.get("date", "") <= today_s], key=lambda x: x["date"])
        last_cutoff = (now.date() - datetime.timedelta(days=365)).isoformat()
        last_slice = [d for d in past_days if d.get("date", "") >= last_cutoff]
        last_packed = _pack_calendar_days(sum(int(d.get("count", 0)) for d in last_slice), last_slice)
        dyn_years = sorted({d["date"][:4] for d in past_days if len(d.get("date", "")) >= 4})
        years_packed = {}
        for ys in dyn_years:
            ydays = [d for d in past_days if d.get("date", "").startswith(ys)]
            if ydays:
                ytot = int(totals.get(ys, sum(int(d.get("count", 0)) for d in ydays)))
                yp = _pack_calendar_days(ytot, ydays)
                if yp:
                    years_packed[ys] = yp
        if last_packed:
            print(f"  [CONTRIB] Public fallback synced lastYear={last_packed['total']}")
            return {"lastYear": last_packed, "years": years_packed}
    except Exception as e:
        print(f"  [WARN] Public contributions fallback failed ({e})")

    return prev_contribs


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--portfolio", default=str(PORTFOLIO_PATH))
    ap.add_argument("--out", default=str(DEFAULT_OUT_JSON))
    ap.add_argument("--media-out", default=str(DEFAULT_MEDIA_OUT))
    args = ap.parse_args()

    token = get_token()
    portfolio = json.loads(Path(args.portfolio).read_text(encoding="utf-8"))
    all_repos, opted_in_private, demo_allowed_repos = collect_repos(portfolio)
    media_out = Path(args.media_out)

    result = {
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "owner": DEFAULT_OWNER,
        "repos": {},
    }

    # Previous good snapshot: used as a fallback so a transient API failure never wipes live data
    prev = {}
    prev_contribs = None
    prev_path = Path(args.out)
    if prev_path.exists():
        try:
            prev_doc = json.loads(prev_path.read_text(encoding="utf-8"))
            prev = prev_doc.get("repos", {})
            prev_contribs = prev_doc.get("contributions")
        except Exception:
            prev = {}

    # Purge stale mirrored private media directories for any repo no longer opted in
    priv_root = media_out / "private"
    if priv_root.exists():
        allowed_slugs = {
            (rk if split_owner_repo(rk)[0] == DEFAULT_OWNER else f"{split_owner_repo(rk)[0]}__{split_owner_repo(rk)[1]}")
            for rk in opted_in_private
        }
        for child in priv_root.iterdir():
            if child.is_dir() and child.name not in allowed_slugs:
                shutil.rmtree(child, ignore_errors=True)
                print(f"  [CLEAN] Removed revoked private media mirror: {child}")

    contribs = sync_contributions(DEFAULT_OWNER, token, prev_contribs=prev_contribs)
    if contribs:
        result["contributions"] = contribs

    for repo_key in sorted(all_repos, key=str.lower):
        owner, repo = split_owner_repo(repo_key)
        try:
            info = api_get(f"repos/{owner}/{repo}", token)
        except RateLimited as e:
            print(f"  [RATE] {e}; keeping previous snapshot for remaining repos")
            info = None
            rate_limited = True
        except Exception as e:
            print(f"  [ERR]  {repo_key}: {e}; keeping previous snapshot")
            info = None
        if not info:
            print(f"  [MISS] {repo_key}: not accessible or not found")
            if repo_key in prev:
                fallback = json.loads(json.dumps(prev[repo_key]))
                kept_demos = []
                stripped = 0
                for d in fallback.get("demos", []):
                    src = d.get("src") or ""
                    if src and not src.startswith(("http://", "https://")) and not (ROOT / src).exists():
                        stripped += 1
                        continue
                    for k in ("poster", "fullUrl"):
                        v = d.get(k) or ""
                        if v and not v.startswith(("http://", "https://")) and not (ROOT / v).exists():
                            d.pop(k, None)
                    kept_demos.append(d)
                if stripped:
                    print(
                        f"  [WARN] {repo_key}: pruned {stripped} relative demo(s) missing on disk "
                        "(set PORTFOLIO_SYNC_TOKEN secret to mirror private demos in CI)"
                    )
                fallback["demos"] = kept_demos
                result["repos"][repo_key] = fallback
            continue

        is_private = bool(info.get("private", False))
        branch = info.get("default_branch") or "master"
        entry = {
            "name": info["name"],
            "owner": owner,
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

        # Fetch portfolio-media release metadata (runners for public repos, or Tier 2 private mirror if opted in)
        rel_obj = None
        if not is_private or repo_key in opted_in_private:
            rel_obj = api_get(f"repos/{owner}/{repo}/releases/tags/portfolio-media", token)
            if rel_obj and not is_private:
                for asset in rel_obj.get("assets", []):
                    name = asset.get("name", "")
                    if name.lower().endswith((".jar", ".exe", ".apk", ".zip")):
                        entry["runners"].append({
                            "name": name,
                            "url": asset.get("browser_download_url", ""),
                            "size": int(asset.get("size", 0)),
                            "ext": Path(name).suffix.lower().lstrip("."),
                        })

        # Privacy & demo gate: scrub metadata on un-opted private repos and honor showDemo=False on public repos
        if is_private and repo_key not in opted_in_private:
            entry["stars"] = 0
            entry["language"] = ""
            entry["pushedAt"] = ""
            entry["defaultBranch"] = ""
            entry["demoHiddenByDefault"] = True
            result["repos"][repo_key] = entry
            print(f"  [PRIV] {repo_key}: scrubbed private entry (demos disabled by default)")
            continue
        if repo_key not in demo_allowed_repos:
            entry["demoHiddenByDefault"] = True
            result["repos"][repo_key] = entry
            print(f"  [SKIP] {repo_key}: showDemo disabled in portfolio.json")
            continue

        # Fetch assets/portfolio/manifest.json
        m_obj = api_get(f"repos/{owner}/{repo}/contents/assets/portfolio/manifest.json?ref={branch}", token)
        if m_obj and m_obj.get("content"):
            try:
                manifest = json.loads(base64.b64decode(m_obj["content"]).decode("utf-8"))
            except Exception as e:
                print(f"  [WARN] {repo_key}: invalid manifest.json ({e})")
                manifest = {}

            for item in manifest.get("items", []):
                kind = item.get("type", "image")
                if is_private:
                    # Server-side mirroring via PORTFOLIO_SYNC_TOKEN into same-origin media/private/
                    if item.get("repoPath"):
                        src = sync_private_repo_file(owner, repo, branch, item["repoPath"], token, media_out)
                    elif item.get("src"):
                        src = sync_private_repo_file(owner, repo, branch, f"assets/portfolio/{item['src']}", token, media_out)
                    else:
                        src = None
                    if item.get("posterRepoPath"):
                        poster = sync_private_repo_file(owner, repo, branch, item["posterRepoPath"], token, media_out)
                    elif item.get("poster"):
                        poster = sync_private_repo_file(owner, repo, branch, f"assets/portfolio/{item['poster']}", token, media_out)
                    else:
                        poster = None
                    full_url = sync_private_release_asset(owner, repo, rel_obj, item.get("fullAsset", ""), token, media_out) if item.get("fullAsset") else None
                else:
                    if item.get("url"):
                        src = item["url"]
                    elif item.get("repoPath"):
                        src = resolve_raw_url(owner, repo, branch, item["repoPath"])
                    elif item.get("src"):
                        src = resolve_raw_url(owner, repo, branch, f"assets/portfolio/{item['src']}")
                    else:
                        src = None

                    if item.get("posterUrl"):
                        poster = item["posterUrl"]
                    elif item.get("posterRepoPath"):
                        poster = resolve_raw_url(owner, repo, branch, item["posterRepoPath"])
                    elif item.get("poster"):
                        poster = resolve_raw_url(owner, repo, branch, f"assets/portfolio/{item['poster']}")
                    else:
                        poster = None

                    full_url = item.get("fullUrl")
                    if not full_url and item.get("fullAsset"):
                        full_url = f"https://github.com/{owner}/{repo}/releases/download/portfolio-media/{urllib.parse.quote(item['fullAsset'])}"

                if not src:
                    continue
                demo = {
                    "type": kind,
                    "src": src,
                    "title": item.get("title") or repo,
                    "repo": repo_key,
                }
                if poster:
                    demo["poster"] = poster
                if full_url:
                    demo["fullUrl"] = full_url
                for k in ("width", "height", "duration", "hasAudio", "fit", "speedFactor", "fullDuration", "fullSizeBytes"):
                    if k in item:
                        demo[k] = item[k]
                entry["demos"].append(demo)

        result["repos"][repo_key] = entry
        print(f"  [SYNC] {repo_key:36s} | demos={len(entry['demos']):2d} | runners={len(entry['runners'])} | stars={entry['stars']} | {entry['language']}")

    out_path = Path(args.out)
    if not result["repos"] and prev:
        print("ERROR: sync produced zero repos (network down or rate limited); keeping existing data file.", file=sys.stderr)
        sys.exit(1)
    payload_hash = hashlib.sha256(
        json.dumps(result, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()[:8]
    result["_meta"] = {
        "schemaVersion": 3,
        "source": "github-rest-sync",
        "generatedAt": result["generatedAt"],
        "hash": payload_hash,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(out_path.suffix + ".tmp")
    tmp_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    tmp_path.replace(out_path)
    print(f"Wrote {out_path} ({len(result['repos'])} repos, hash={payload_hash})")


if __name__ == "__main__":
    main()
