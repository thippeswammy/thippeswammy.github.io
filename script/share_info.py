#!/usr/bin/env python3
"""Zero-dependency CLI to inspect, copy-format, and verify LinkedIn/social share links from data/projects_api.json.

Usage:
    python3 script/share_info.py --list
    python3 script/share_info.py autosegmentor
    python3 script/share_info.py --featured
    python3 script/share_info.py --verify
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API_PATH = ROOT / "data" / "projects_api.json"
PORTFOLIO_PATH = ROOT / "data" / "portfolio.json"
LIVE_PATH = ROOT / "data" / "github_live.json"
SW_PATH = ROOT / "sw.js"


def cmd_list(api: dict) -> int:
    print(f"Portfolio Share API v{api.get('schemaVersion')} ({api['counts']['total']} projects, {api['counts']['withShowreel']} showreel routes)\n")
    print("FEATURED ROUTES:")
    for slug_name, f in (api.get("featured") or {}).items():
        print(f"  f/{slug_name:<12} -> {f['shareUrl']}  ({f.get('width')}x{f.get('height')})")
    print("\nPROJECT ROUTES:")
    for pid, p in (api.get("projects") or {}).items():
        sr = p["links"].get("shareShowreel") or "-"
        og = p.get("og") or {}
        dim = f"{og.get('width')}x{og.get('height')}" if og.get("width") else "no-thumb"
        print(f"  {pid:<34} [{dim}]  /p -> {p['links']['shareDetails']}   /s -> {sr}")
    return 0


def cmd_one(api: dict, query: str) -> int:
    q = query.strip().lower()
    featured = api.get("featured") or {}
    if q in featured:
        print(json.dumps(featured[q], indent=2))
        return 0
    projects = api.get("projects") or {}
    matches = [p for pid, p in projects.items() if pid.lower() == q or q in pid.lower() or q in p.get("title", "").lower()]
    if not matches:
        print(f"No project or featured route matching {query!r}. Run --list to view all IDs.", file=sys.stderr)
        return 1
    for p in matches:
        print(f"=== {p['title']} ({p['id']}) ===")
        print(f"  Category      : {p['category']}")
        print(f"  LinkedIn /p   : {p['links']['shareDetails']}")
        if p["links"].get("shareShowreel"):
            print(f"  Showreel /s   : {p['links']['shareShowreel']}")
        print(f"  Direct URL    : {p['links']['directDetails']}")
        og = p.get("og") or {}
        print(f"  OG Thumbnail  : {og.get('image')} ({og.get('width')}x{og.get('height')})")
        print(f"  Summary       : {p['summary']}\n")
    return 0


def cmd_verify(api: dict) -> int:
    import re
    portfolio = json.loads(PORTFOLIO_PATH.read_text(encoding="utf-8"))
    live = json.loads(LIVE_PATH.read_text(encoding="utf-8"))
    errors: list[str] = []

    # 1. Verify hidden projects do not leak into projects_api, /p, /s, or github_live
    hidden_ids: set[str] = set()
    hidden_repos: set[str] = set()
    for part in portfolio.get("parts", []):
        for f in part.get("featured", []):
            if f.get("showProject") is False or f.get("hidden") is True:
                hidden_ids.add(f["id"])
                if f.get("repo"):
                    hidden_repos.add(f["repo"])
    for hid in hidden_ids:
        if hid in (api.get("projects") or {}):
            errors.append(f"Hidden project {hid} present in projects_api.json")
        if (ROOT / "p" / f"{hid}.html").exists():
            errors.append(f"Hidden project /p/{hid}.html exists")
        if (ROOT / "s" / f"{hid}.html").exists():
            errors.append(f"Hidden project /s/{hid}.html exists")
    for hr in hidden_repos:
        if hr in (live.get("repos") or {}):
            errors.append(f"Hidden repo {hr} present in github_live.json")

    # 2. Verify every project route & 1200x630 thumb exists
    for pid, p in (api.get("projects") or {}).items():
        if not (ROOT / "p" / f"{pid}.html").exists():
            errors.append(f"Missing p/{pid}.html")
        if p.get("hasShowreel") and not (ROOT / "s" / f"{pid}.html").exists():
            errors.append(f"Missing s/{pid}.html")
        og = p.get("og") or {}
        if og.get("width") != 1200 or og.get("height") != 630:
            errors.append(f"Thumbnail for {pid} is {og.get('width')}x{og.get('height')} (expected 1200x630)")
        if not (ROOT / "assets" / "p-thumbs" / f"{pid}.jpg").exists():
            errors.append(f"Missing assets/p-thumbs/{pid}.jpg")

    # 3. Verify featured routes
    for slug_name, f in (api.get("featured") or {}).items():
        if not (ROOT / "f" / f"{slug_name}.html").exists():
            errors.append(f"Missing f/{slug_name}.html")
        if f.get("width") != 1200 or f.get("height") != 630:
            errors.append(f"Featured thumb f-thumbs/{slug_name}.jpg is {f.get('width')}x{f.get('height')} (expected 1200x630)")

    # 4. Verify relative media paths in github_live.json exist locally
    for rk, r in (live.get("repos") or {}).items():
        for d in r.get("demos") or []:
            for k in ("src", "poster", "fullUrl"):
                v = d.get(k) or ""
                if v and not v.startswith(("http://", "https://")) and not (ROOT / v).exists():
                    errors.append(f"Missing local relative media for {rk}.{k}: {v}")

    # 5. Verify sw.js precaches all local JS/CSS referenced by index.html & showreel.html
    sw_txt = SW_PATH.read_text(encoding="utf-8")
    sw_urls = set(re.findall(r"'\./([^']*)'", sw_txt))
    for html_name in ("index.html", "showreel.html"):
        h = (ROOT / html_name).read_text(encoding="utf-8")
        for ref in re.findall(r'(?:href|src)="(assets/(?:css|js)/[^"]+)"', h):
            if ref not in sw_urls:
                errors.append(f"{html_name} asset {ref} missing from sw.js PRECACHE_URLS")

    if errors:
        for e in errors:
            print(f"  [FAIL] {e}", file=sys.stderr)
        return 1
    print(
        f"PASS: Verified {len(api.get('projects') or {})} projects, {len(api.get('featured') or {})} featured routes, "
        "all 1200x630 OG thumbs, 0 privacy leaks, all relative media present, 100% SW precache parity."
    )
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("query", nargs="?", help="Project ID, featured slug, or substring to inspect")
    ap.add_argument("--list", action="store_true", help="List all featured and project share routes")
    ap.add_argument("--featured", action="store_true", help="Print all featured LinkedIn routes as JSON")
    ap.add_argument("--verify", action="store_true", help="Run full privacy, route, OG size, media & SW verification")
    args = ap.parse_args()

    api = json.loads(API_PATH.read_text(encoding="utf-8"))
    if args.verify:
        return cmd_verify(api)
    if args.featured:
        print(json.dumps(api.get("featured") or {}, indent=2))
        return 0
    if args.list or not args.query:
        return cmd_list(api)
    return cmd_one(api, args.query)


if __name__ == "__main__":
    raise SystemExit(main())
