---
name: portfolio-project-media-workflow
description: >-
  End-to-end procedure, architecture, media standards, privacy rules, and UI design
  conventions for adding or updating projects and demo media in thippeswammy.github.io.
  Use this skill whenever adding a new project, attaching demo videos/images or runnable
  binaries (.jar/.exe/.apk), updating deferred repos (VO/SLAM, LaneLinesDetection,
  connect2park), syncing live GitHub metadata, or modifying the portfolio's widescreen
  MediaStage UI.
---

# Portfolio Project & Media Workflow

Use this runbook whenever adding a new project or updating media/metadata on `thippeswammy.github.io`. For full schema specs, CSS layout rules, and `MediaStage` internals, read [design-and-schema.md](./references/design-and-schema.md). For declarative section ordering, GitHub Pages vs. Hugging Face Space layout profiles (`data/layout.json`), modular section boundaries, and visibility invariants, also follow [ARCHITECTURE.md](../../../ARCHITECTURE.md) and [portfolio-architecture.md](../../rules/portfolio-architecture.md).

## Core Principles (Non-Negotiable)

1. **Always work on a new branch** (never commit directly to `master`).
2. **Preserve existing copy**: `data/portfolio.json` is the single source of truth for project titles, taglines, descriptions, and bullet points. Never rewrite existing copy unless the user asks.
3. **Respective repos own their assets**: Standardized media lives in `<repo>/assets/portfolio/` (with `manifest.json`) on each repo's default branch. Local Drive download folders (e.g. `Downloads/project_organized`) are local inputs only — never create a repo for them.
4. **Complete Video > Short GIF**: Always inspect durations and prefer complete MP4 recordings over trimmed preview GIFs.
5. **Zero leaked tokens & default-off private demos**:
   - Never place any GitHub PAT in frontend JS/HTML/JSON.
   - `script/sync_github_portfolio.py` runs server-side in GitHub Actions using secret `PORTFOLIO_SYNC_TOKEN` (or `gh auth token` locally).
   - Private repositories default to `"showDemo": false` in `data/portfolio.json` and must **never** have media or URLs synced into `data/github_live.json` unless explicitly opted in with `"showDemo": true`.
6. **Binaries belong in GitHub Releases**: Upload `.jar`, `.exe`, or `.apk` runners to the `portfolio-media` release tag on the respective repo — never commit them to git history.

---

## Procedure: Adding or Updating a Project

### Step 1 — Register Media Sources
Edit [media_sources.json](../../../script/media_sources.json) under `"repos.<RepoName>"`:
- Set `"branch"` to the repo's exact default branch (`gh repo view thippeswammy/<RepoName> --json defaultBranchRef`).
- Add `"items"` entries (`type`: `video` | `image` | `stereo_video`) pointing to `local:<rel_path>` or `github:<Repo>/<branch>/<path>`.
- Set `"fit": "contain"` on diagrams, charts, UI screenshots with text, or non-16:9 captures (square/portrait) so `MediaStage` frames them cleanly over a blurred ambient backdrop without cropping.
- Add `"runners"` (if `.jar`/`.exe`/`.apk` builds exist) for `portfolio-media` GitHub Release upload.
- If a project shares media with another repo (e.g. `MatlabModels` sharing `MBD-dSPACE`), do **not** duplicate binaries — reference `"mediaRepos": ["MBD-dSPACE"]` in `data/portfolio.json`.

### Step 2 — Standardize & Transcode Media
Run [prepare_media.py](../../../script/prepare_media.py):
```bash
python3 script/prepare_media.py --repo <RepoName>
```
What this enforces automatically:
- **Videos**: H.264 (`libx264`, High 4.1, `yuv420p`, `-movflags +faststart`), ≤ 15 MB per clip, AAC 96k audio preserved if present, paired `.poster.webp` extracted.
- **Images**: Standardized `.webp` (max 1400px wide, quality 82, EXIF auto-oriented).
- **Manifest**: Generates `assets/portfolio/manifest.json` with exact `width`, `height`, `duration`, `hasAudio`, and `fit`.

### Step 3 — Publish to the Respective Repository
Run [publish_repo_assets.py](../../../script/publish_repo_assets.py):
```bash
python3 script/publish_repo_assets.py --repo <RepoName> --dry-run
python3 script/publish_repo_assets.py --repo <RepoName>
```
Important safeguards already built in:
- Uses `git add -f assets/portfolio` so repo `.gitignore` rules (like `*.mp4`) cannot silently drop portfolio demos.
- Appends `assets/portfolio/** -filter -diff -merge` to `.gitattributes` if the repo uses Git LFS, avoiding LFS bandwidth quota exhaustion.
- Creates/updates the `portfolio-media` GitHub Release (`--clobber`) for any configured runners.
- **If pushing from a local PC clone** whose SSH remote uses a different key, push via HTTPS with `gh`:
  ```bash
  git -c credential.helper='!gh auth git-credential' push https://github.com/thippeswammy/<RepoName>.git <branch>
  ```
- **If the repo has GitHub Pages (`docs/`) or a Wiki (`wiki/`)** (like `AutoSegmentor` and `ADAS-for-Indian-Road-Vehicle`), align `docs/index.html`, `README.md`, `wiki/Home.md`, repo `homepage`, and `.wiki.git` to match `assets/portfolio/manifest.json`.

### Step 4 — Update `data/portfolio.json` & Sync Live GitHub Data
1. Update [portfolio.json](../../../data/portfolio.json):
   - Featured cards: set `"repo": "<RepoName>"` (or `"repos": [...]` for multi-repo featured cards).
   - Grouped cards: set `"url"` (public) or `"private": true, "showDemo": false` (private default-off), plus optional `"mediaRepos"` / `"runnerRepos"`.
   - Keep all existing prose/bullets untouched unless explicitly requested.
2. Run the live GitHub API sync:
   ```bash
   python3 script/sync_github_portfolio.py
   ```
   This refreshes [github_live.json](../../../data/github_live.json) with live stars, primary language, last-updated date, runner download URLs, and resolved demo playlists.
3. Verify the GitHub Profile README generator still runs cleanly:
   ```bash
   python3 script/build_profile_readme.py > /dev/null
   ```

### Step 5 — Verification Checklist (Required Before Committing)

1. **Automated URL, Privacy & Token Audit**:
   ```bash
   python3 -c "
   import json, urllib.request, concurrent.futures
   live = json.load(open('data/github_live.json'))
   leaks = [k for k,r in live['repos'].items() if r.get('private') and (r.get('demos') or r.get('runners') or r.get('htmlUrl'))]
   assert not leaks, f'Private leak: {leaks}'
   urls = []
   for k, r in live['repos'].items():
       for d in r.get('demos', []):
           urls.append((k, d['src']))
           if d.get('poster'): urls.append((k, d['poster']))
       for rn in r.get('runners', []): urls.append((k, rn['url']))
   def chk(u):
       req = urllib.request.Request(u[1], method='HEAD', headers={'User-Agent':'Mozilla/5.0'})
       try: return (urllib.request.urlopen(req, timeout=15).status, u)
       except Exception as e: return (str(e), u)
   with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
       bad = [r for r in ex.map(chk, urls) if r[0] != 200]
   assert not bad, f'Broken URLs: {bad}'
   print(f'Verified {len(urls)} URLs (0 broken, 0 private leaks)')
   "
   git grep -E "ghp_|gho_|github_pat_" -- ':!script/sync_github_portfolio.py' || echo "Zero leaked tokens"
   ```
2. **Live Browser Check** (`python3 -m http.server 8765 --bind 127.0.0.1`):
   - **Desktop (`1680×1050`)**: Zero horizontal overflow, zero console errors, videos stream via HTTP `206`, all `.st-ctrls` buttons (`<`, `⏸`, `>`, Mute, Expand) fit inside `.stage` without clipping, 3-column bento grid has zero overlap, Cinema Lightbox opens centered with filmstrip & closes on `Esc`.
   - **Mobile (`390×844`)**: Zero horizontal overflow (`html.x === 0`), wrapped CTA buttons, unclipped stage controls.
3. **Commit on the feature branch** (never `master`).
