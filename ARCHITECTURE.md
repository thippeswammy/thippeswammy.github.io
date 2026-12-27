# Portfolio Architecture & Platform-Aware Layout System

`thippeswammy.github.io` and its mirrored Hugging Face Static Space (`huggingface.co/spaces/Thippeswammy/portfolio`) run from **one shared static codebase** with **zero duplicated HTML/CSS/JS**.

All section ordering, platform adaptations, visibility gates, and navigation chrome are **declarative and modular**.

---

## 1. Data vs. Layout vs. Presentation Boundaries

| File | Responsibility (Single Source of Truth) | Must Never Contain |
| :--- | :--- | :--- |
| `data/portfolio.json` | Canonical facts, narrative copy, project items, metrics, skills, experience, publication, education, certifications, and project-level visibility flags (`showProject`, `showDemo`, optional `platforms`). | Section ordering or host-specific layout hacks. |
| `data/layout.json` | Declarative **Section Registry**, **Platform Profiles** (`github`, `huggingface`), host/query detection rules, default accordion open/collapsed modes, Hero CTA order, and `navExtras` (`Showreel`). | Project copy, prose, or raw repo URLs. |
| `data/platform_overrides.json` | External platform framing & sync config (GitHub profile README, LinkedIn first-person kit, Hugging Face Collections). | Runtime DOM section order. |
| `data/github_live.json` | Auto-synced live GitHub repo stats, demo playlists, and release runners. | Hand-edited overrides. |
| `data/github_activity.json` | Auto-synced contribution calendars, streaks, and org scopes. | Hand-edited overrides. |
| `data/hf_live.json` | Auto-synced Hugging Face models, datasets, downloads, likes, and collections. | Hand-edited overrides. |

---

## 2. Conceptual Layers, Reusable Template Modes & Platform Profiles

Every section belongs to one of 5 layers and renders through **three fixed, reusable template modes** so each host showcases its own ecosystem in full depth while keeping one canonical data source:

| Template Mode | Purpose | Examples |
| :--- | :--- | :--- |
| **`full`** | Complete interactive experience (MediaStage videos, filters, drawers, heatmaps, detail modals). | `activity` & projects on `github`; `huggingface` (with inline previews & CLI/Python tabs) on `huggingface`. |
| **`teaser`** | Compact 1-card live KPI strip + clickable chips + primary CTA routing directly to the ecosystem's home host (`target="_blank"`). | `huggingface` on `github`; `activity` on `huggingface`. |
| **`directory`** | Categorized compact project index where every click deep-links directly to `https://thippeswammy.github.io/?open=details#<anchor>`. | `github-directory` on `huggingface` (and future non-GitHub hosts). |

| Position | GitHub Pages (`github` — default · `amber` + `highway`) | Hugging Face Space (`huggingface` · `indigo` + `neural`) |
| :---: | :--- | :--- |
| **Top** | `hero` (Primary CTA: Resume · full showreel) | `hero` (Primary CTA: Hugging Face · AI/CV showreel · mirror pill) |
| **1** | `activity` (`full` — compact, unnumbered) | `huggingface` (`full` — Models/Datasets open, previews, CLI/Python tabs) |
| **2** | `experience` | `publication` (IEEE DISCOVER 2026 ↔ `SDVLab/GITAM-Campus-AV`) |
| **3** | `publication` (IEEE DISCOVER 2026) | `github-directory` (`directory` — compact index → GitHub Pages) |
| **4** | `cv-ml` (`full` — Computer Vision & Machine Learning) | `activity` (`teaser` — 1-row Pulse Strip → GitHub Pages `#activity`) |
| **5** | `robotics` (`full` — Autonomous Robotics & Spatial Intelligence) | `experience` |
| **6** | `more-work` (`full` — collapsed by default) | `skills` |
| **7** | `huggingface` (`teaser` — KPI & chips → HF Space) | `education` (Certs cross-link to GitHub Pages) |
| **8** | `skills` | `contact` |
| **9** | `education` (Education & Certifications drawer) | — |
| **10** | `contact` | — |

### Per-Platform Visual Identity & Cross-Host Routing

- **Profile `appearance`** in `data/layout.json` overrides `data/portfolio.json`'s default theme & 3D background scene on both `index.html` and `showreel.html`, scoped per platform in `localStorage` (`portfolio_prefs_v4:<platformId>`).
- **Cross-host router (`Portfolio.platform.resolveAnchorHref`)**:
  - Local rendered anchor → `#anchor`.
  - Globally visible project not rendered locally (e.g. from `huggingface`) → `https://thippeswammy.github.io/?open=details#<anchor>` (`target="_blank" rel="noopener"`).
  - `#activity` on non-GitHub hosts → `https://thippeswammy.github.io/#activity`.
  - `#huggingface` / `#hf-*` on non-HF hosts → `https://huggingface.co/spaces/Thippeswammy/portfolio` (while individual artifact chips link straight to `https://huggingface.co/...`).
  - Hidden projects (`showProject: false`, e.g. `InfratrackAdas` / `#infrastructer`) return `null` everywhere.
- **Showreel (`showreel.html`)**: Runs natively on both hosts wearing the active host's `appearance` theme/3D scene; on `huggingface`, `"Explore Project"` routes externally to GitHub Pages (`?open=details#<anchor>`).

### Host Detection & Local Preview

Resolved by `assets/js/platform.js` from `data/layout.json`:
1. Explicit query parameter override: `?view=hf` (or `huggingface`, `space`) / `?view=github` (or `gh`, `pages`).
2. Hostname rules: `*.hf.space` and `*.huggingface.co` → `huggingface`; `*.github.io` → `github`.
3. Fallback default: `github`.

The resolved platform is tagged on `<html data-platform="github|huggingface">` and preserved across links to `showreel.html` whenever `?view=` is explicitly set.

---

## 3. Modular JavaScript Runtime

```text
assets/js/
├── core.js                # Shared Portfolio namespace, ICONs, helpers, Portfolio.sections registry
├── platform.js            # Host/query profile resolver (data/layout.json) & Portfolio.visibility
├── cards.js               # Pure reusable UI primitives (partHead, Feature/Repo cards, Groups, Certs)
├── sections/
│   ├── hero.js            # Registers 'hero' (platform-aware CTA order, context pill, Hero reel)
│   ├── projects.js        # Registers 'project-part' (cv-ml, robotics) and 'more-work'
│   └── career.js          # Registers 'experience', 'publication', 'skills', 'education', 'contact'
├── activity/
│   ├── store.js           # Activity state & normalization
│   ├── marquee.js         # Org rolling strip
│   ├── calendar.js        # Heatmap & lifetime matrix
│   ├── overview.js        # KPI strip & repo overview
│   ├── rolling-stack.js   # Chronological timeline
│   └── index.js           # Registers 'activity'
├── hf-hub.js              # Registers 'huggingface' (enforces visibility & host-aware buttons)
├── composer.js            # Sole DOM orchestrator (#app, 01..NN numbers, #nav, #outline-wrap, #footer)
├── media-stage.js         # MediaStage players & Cinema Lightbox
├── app.js                 # Bootloader, event delegation, split-card fitting, GSAP/Lenis motion
└── showreel.js            # Standalone 3-slot Coverflow Showreel (syncs nav with data/layout.json)
```

### Section Module Contract

Every section registers with `Portfolio.sections.register(moduleName, { render(ctx) })` and returns:
- `null` if the section has no visible content (composer skips it cleanly—zero blank slots, zero broken numbers).
- `{ html, children, navLabel?, outlineLabel?, id? }` when rendered.

`ctx` supplies `{ data, section, profile, platformId, explicitQuery, visibleAnchors, num }`.

---

## 4. Unified Visibility & Privacy Hierarchy

1. **Section level (`data/layout.json`)**: `enabled: false` removes a section from DOM, `01..NN` numbering, Top Nav, and Page Outline automatically.
2. **Project level (`data/portfolio.json`)**:
   - `showProject: false` hides the project from Main Portfolio, Showreel, Hero Reel, and anchor visibility maps.
   - `showDemo: false` (default for `private: true`) suppresses all videos, images, and diagrams.
   - Optional `platforms: ["github", "huggingface"]` scopes a project to specific platform profiles.
3. **Cross-module anchor integrity (`Portfolio.visibility.isAnchorVisible`)**:
   - `hf-hub.js` and `cards.js` (certifications) verify every internal `#anchor` against `visibleAnchors` before emitting `"Project Details"` / `"View Project"` buttons. Hidden projects (e.g., `InfratrackAdas` / `#infrastructer` when `showProject: false`) never produce dead links.
4. **Group defaults (`defaultGroupOpen`)**:
   - Core project groups (`cv-repos`, `slam-repos`, `ros-repos`) use `"auto"` (open on desktop `> 768px`, collapsed on mobile).
   - `more-work` groups (`embedded`, `software`) and `huggingface` groups (`hf-models`, `hf-datasets`, `hf-collections`) default to `"collapsed"` across viewports and auto-open on click, hash deep-link (`#embedded`, `#software`, `#repo-*`, `#hf-models`, `#hf-datasets`, `#hf-collections`), or active top-level filtering/search.
