---
description: Mandatory architectural, section-ordering, platform-profile, modularity, and visibility rules for thippeswammy.github.io and its mirrored Hugging Face Static Space. Always follow when modifying UI layout, sections, navigation, JS modules, or visibility.
---

# Portfolio Architecture & Modularity Contract (Non-Negotiable)

Before editing any UI layout, section, navigation, or JavaScript module in `thippeswammy.github.io`, read `ARCHITECTURE.md` and obey every invariant below:

1. **Declarative Layout Only (`data/layout.json`)**:
   - Never hardcode section order, host detection, or default group open/collapsed states inside JS renderers.
   - All section ordering, profile differences (`github` vs. `huggingface`), Hero CTA priority, and `navExtras` MUST be edited in `data/layout.json`.
   - Keep project sections contiguous (`cv-ml` → `robotics` → `publication` → `more-work`); do not scatter project categories across unrelated sections.

2. **Strict Separation of Concerns**:
   - `data/portfolio.json` owns canonical content, prose, metrics, and project visibility (`showProject`, `showDemo`, optional `platforms`). Never rewrite existing prose unless asked.
   - `data/layout.json` owns UI structure, section registry, and platform profiles.
   - `assets/js/cards.js` owns pure reusable card/group/header UI primitives (zero ordering logic).
   - `assets/js/sections/*`, `assets/js/activity/index.js`, and `assets/js/hf-hub.js` own individual section rendering via `Portfolio.sections.register(name, { render(ctx) })`.
   - `assets/js/composer.js` is the **sole** orchestrator of DOM assembly, sequential `01..NN` numbering, Top Nav (`#nav`), Collapsible Page Outline (`#outline-wrap`), and Footer (`#footer`). Never create a monolithic `render.js` again.

3. **Single-Source Navigation & Numbering Invariant**:
   - Top Nav (`#nav`), Page Outline (`#outline-wrap`), sequential `01..NN` numbers, and `showreel.html` navigation MUST derive from `data/layout.json` and the composer's rendered section list.
   - Never hardcode duplicate nav links that can drift out of sync.

4. **Zero-Leak Visibility & Cross-Module Anchor Invariant**:
   - Respect `Portfolio.visibility.isProjectVisible(item, platformId)` and `Portfolio.visibility.isMediaAllowed(item, priv, platformId)` everywhere (Main Portfolio, HF Hub, Showreel, Hero Reel).
   - Never render an internal `#anchor` button (e.g., `"Project Details"` in `hf-hub.js` or `"View Project"` in certifications) unless `Portfolio.visibility.isAnchorVisible(anchor)` is true.
   - Never bypass default-off private demo rules (`private: true` requires explicit `showDemo: true`).

5. **Service Worker & Deployment Parity**:
   - Whenever adding, renaming, or removing JS/CSS/JSON runtime assets, update `PRECACHE_URLS` and bump `CACHE_NAME` in `sw.js`.
   - Keep `data/portfolio.json` backwards-compatible with `script/sync_github_portfolio.py`, `script/build_profile_readme.py`, and `../thippeswammy/scripts/sync_huggingface.py`.

6. **Mandatory Dual-Platform Verification Gate**:
   - Always work on a feature branch (never commit directly to `master`).
   - Verify EVERY layout or UI change in **both** profiles on Desktop (`1680×1050`) and Mobile (`390×844`):
     - `/?view=github` (GitHub Pages profile)
     - `/?view=hf` (Hugging Face Space profile)
     - `/showreel.html?view=github` and `/showreel.html?view=hf`
   - Confirm: exact section order matches `data/layout.json`, Nav & Outline match DOM order 100%, zero console errors, zero broken internal `#anchors`, zero horizontal overflow.
