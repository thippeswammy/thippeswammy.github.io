# Portfolio Design System, Media Manifest & Schema Reference

## 1. Per-Repo Media Manifest (`assets/portfolio/manifest.json`)

Every repository participating in the portfolio showcase stores its standardized media in `assets/portfolio/` alongside a `manifest.json`:

```json
{
  "schemaVersion": 1,
  "repo": "LaneMappingTool",
  "updatedAt": "2026-12-11T18:20:00Z",
  "items": [
    {
      "type": "video",
      "src": "lane_mapping_tool_v3.mp4",
      "poster": "lane_mapping_tool_v3.poster.webp",
      "title": "Lane Graph v3: Spline Smoothing & Junction Logic",
      "width": 1600,
      "height": 900,
      "duration": 29.42,
      "hasAudio": true
    },
    {
      "type": "image",
      "src": "hotspot_analysis.webp",
      "title": "Curvature & Path Hotspot Analysis",
      "width": 1400,
      "height": 933,
      "fit": "contain"
    }
  ]
}
```

### Field Rules
- `type`: `"video"` or `"image"`.
- `src` vs `url`: Use relative `src` for files committed in `assets/portfolio/` (resolved to `raw.githubusercontent.com`). Use absolute `url` when the repo already hosts `faststart` MP4s on GitHub Pages (e.g., `AutoSegmentor` → `https://thippeswammy.github.io/AutoSegmentor/media/...`).
- `poster` / `posterUrl`: Always pair every video with a `.poster.webp` so cards paint immediately before `IntersectionObserver` triggers video load.
- `fit`: Omit for standard 16:9 / 16:10 video/photo fills; set `"contain"` for technical diagrams, charts, Simulink models, evaluation curves, or square/portrait recordings. `assets/media-stage.js` also auto-enables `contain` whenever `|mediaRatio - stageRatio| / stageRatio > 0.22`.

---

## 2. `data/portfolio.json` Linking & Privacy Fields

Add only structured metadata fields while keeping existing narrative copy unchanged:

```json
{
  "id": "project-anchor-id",
  "repo": "PrimaryRepoName",
  "repos": ["RepoA", "RepoB"],
  "mediaRepos": ["SharedMediaRepo"],
  "runnerRepos": ["RepoWithReleaseRunners"],
  "showDemo": false,
  "pipeline": ["Stage 1", "Stage 2", "Stage 3"]
}
```

- **Private repo opt-in**: Private entries default to `"showDemo": false`. To enable a private project's showcase publicly:
  1. Push its curated `assets/portfolio/` + `manifest.json` to the private repo.
  2. Set `"showDemo": true` on that entry in `data/portfolio.json`.
  3. On deploy, `.github/workflows/deploy-portfolio.yml` uses `PORTFOLIO_SYNC_TOKEN` to copy those approved assets into `_site/media/private/<repo>/` and emit same-origin URLs in `data/github_live.json`.

---

## 3. Visual & Widescreen UI Style System (`index.html`, `assets/media-stage.js`, `assets/portfolio.js`, `assets/fx.js`)

### Theme & Visual Identity
- **Palette**: `--bg: #06060f`, `--bg-light: #0a0c1a`, `--bg-card: rgba(11, 14, 30, 0.86)`, `--indigo: #6366f1`, `--cyan: #06b6d4`, `--purple: #a855f7`, `--private: #c4b5fd`.
- **Fonts**: `Outfit` (headings), `Inter` (body), `JetBrains Mono` (pills, counters, tech tags, metadata).
- **Ambient Effects (`assets/fx.js`)**: 3D SLAM point-cloud canvas (`#cloud`), 4 accent theme swatches (Indigo, Emerald, Amber, Rose), cursor glow, magnetic buttons, subtle card tilt (**suppressed over `.stage` and `.cinema-lb`** so media controls stay steady).

### Widescreen Layout Rhythm (Zero Empty Side Gutters)
- **Fluid container**: `.wrap { max-width: min(1560px, 94vw); }` and `header.top { max-width: min(1580px, 95vw); }`.
- **Hero**: 2-column grid (`minmax(0, 1.15fr) minmax(0, 0.85fr)`) — narrative, CTAs, and 3 inline fact cards on left; animated avatar ring + live auto-cycling Featured Showreel on right.
- **Featured Projects (1-to-1 Split Stage)**: `.feature.has-stage` splits narrative and `16/10` `.stage` side-by-side on desktop (`>= 1060px`), alternating media left/right on even cards (`.alt`). Projects without demos span cleanly without empty boxes.
- **Grouped Projects (Adaptive Bento Grid)**: `.items` uses `grid-template-columns: repeat(auto-fill, minmax(min(100%, 400px), 1fr))` — 3 columns on widescreen desktop, 2 on laptops, 1 on mobile. Private default-off cards display a clean `Demo hidden by default` badge with zero media boxes.
- **Experience / Skills / Education**: 2-column desktop Experience and Education grids; 4-column desktop Skills grid.

### MediaStage Robustness & Controls (`assets/media-stage.js`)
- **Fixed stage aspect ratios** (`16/10` featured, `16/9` compact/hero) prevent vertical layout jumps across mixed resolutions.
- **Ambient blur framing**: `.stage.fit-contain` fades in `.st-ambient` (`filter: blur(28px) saturate(1.35) brightness(0.42)`) behind `object-fit: contain` media.
- **Overflow prevention (critical CSS invariants)**:
  - `.hero-left`, `.hero-right`, `.hero-reel`, `.stage`, `.st-bar`, `.st-meta` MUST keep `min-width: 0`.
  - `.st-chrome` MUST use `grid-template-columns: minmax(0, 1fr)` so long `.st-caption` strings truncate cleanly with `text-overflow: ellipsis` instead of pushing `.st-ctrls` past the right border or causing mobile horizontal overflow.
- **Interactive controls**: Back (`‹`), Hold/Pause (`⏸`/`▶` toggling `.is-held` and pausing auto-advance/Ken Burns), Forward (`›`), clickable segmented progress bars, Mute/Unmute (shown only when `hasAudio: true`), and Expand (`⛶`) into the standalone full-viewport **Cinema Lightbox** (`.cinema-lb`, `position: fixed; inset: 0; z-index: 4500`) with bottom thumbnail filmstrip and `←` / `→` / `Space` / `Esc` shortcuts.
- **Performance**: `IntersectionObserver` lazy playback (`preload="none"` off-screen, max 2 concurrent active stages), `visibilitychange` pause/resume, and full `prefers-reduced-motion` support.
