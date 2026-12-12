#!/usr/bin/env python3
"""Standardize active portfolio project media into web-ready assets/portfolio/ bundles.

Supports unified schemaVersion 2 manifests:
  - In-place repo files (`repoPath`) -> Zero duplication! Probes metadata & extracts
    only a `.poster.webp` (for videos) without copying existing repo media.
  - Tier 1 Videos/GIFs -> H.264 (yuv420p, +faststart, <= 14.8 MB) + .poster.webp
  - Tier 2 Large Videos (`speed` + `full_release`) ->
      1) Fast timelapse showcase in assets/portfolio/ (<= 14.8 MB) + .poster.webp
      2) Full uncut 1x HD H.264 (+faststart, <= 95 MB) in release_videos/ for
         uploading to the repo's `portfolio-media` GitHub Release.
  - Images      -> WebP (max 1400px, quality 82, EXIF oriented)
  - Stereo AVIs -> Side-by-side H.264 MP4 + .poster.webp
  - CARLA PNGs  -> Smooth H.264 timelapse MP4 + WebP still
"""
import argparse
import datetime
import json
import os
import subprocess
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "script" / "media_sources.json"
DEFAULT_STAGE = Path(os.environ.get("PORTFOLIO_STAGE_DIR", str(Path(tempfile.gettempdir()) / "portfolio_staged_media")))
DEFAULT_OWNER = "thippeswammy"
MAX_VIDEO_BYTES = 14_800_000      # stay safely under 15 MB per git-committed video
MAX_RELEASE_VIDEO_BYTES = 95_000_000  # stay comfortably under 100 MB per Release HD stream


def run(cmd, check=True):
    return subprocess.run(cmd, check=check, capture_output=True, text=True)


def parse_repo_key(repo_key: str, cfg: dict) -> tuple[str, str]:
    """Return (owner, repo_name) from repo key or cfg['owner']."""
    if "/" in repo_key:
        owner, name = repo_key.split("/", 1)
        return owner, name
    return cfg.get("owner", DEFAULT_OWNER), repo_key


def stage_slug(owner: str, repo_name: str) -> str:
    return repo_name if owner == DEFAULT_OWNER else f"{owner}__{repo_name}"


def probe(path: Path) -> dict:
    p = run([
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_type,codec_name,pix_fmt,width,height:format=duration,size",
        "-of", "json", str(path),
    ])
    data = json.loads(p.stdout)
    vstream = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), {})
    astream = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    fmt = data.get("format", {})
    return {
        "codec": vstream.get("codec_name", ""),
        "pix_fmt": vstream.get("pix_fmt", ""),
        "width": int(vstream.get("width", 0)),
        "height": int(vstream.get("height", 0)),
        "duration": round(float(fmt.get("duration", 0) or 0), 2),
        "size": int(fmt.get("size", 0) or path.stat().st_size),
        "hasAudio": astream is not None,
    }


def fetch_source(spec: str, local_root: Path, cache_dir: Path, default_owner: str = DEFAULT_OWNER) -> Path:
    if spec.startswith("local:"):
        rel = spec[len("local:"):]
        p = local_root / rel
        if not p.exists():
            # Resilient fallback if a local folder has trailing whitespace/newline in its name
            parts = Path(rel).parts
            if parts:
                cand_dir = next((d for d in local_root.iterdir() if d.is_dir() and d.name.strip() == parts[0]), None)
                if cand_dir:
                    p = cand_dir.joinpath(*parts[1:])
        if not p.exists():
            raise FileNotFoundError(f"Missing local source: {p}")
        return p
    if spec.startswith("github:"):
        # Supports github:Repo/branch/rel OR github:Owner/Repo/branch/rel (via ghrepo:)
        rest = spec[len("github:"):]
        parts = rest.split("/", 2)
        repo, branch, rel = parts[0], parts[1], parts[2]
        return fetch_github_blob(default_owner, repo, branch, rel, cache_dir)
    if spec.startswith("ghrepo:"):
        # ghrepo:Owner/Repo/branch/path/to/file
        rest = spec[len("ghrepo:"):]
        parts = rest.split("/", 3)
        owner, repo, branch, rel = parts[0], parts[1], parts[2], parts[3]
        return fetch_github_blob(owner, repo, branch, rel, cache_dir)
    raise ValueError(f"Unsupported source spec: {spec}")


def fetch_github_blob(owner: str, repo: str, branch: str, rel: str, cache_dir: Path) -> Path:
    dest = cache_dir / owner / repo / rel
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{urllib.parse.quote(rel)}"
    try:
        urllib.request.urlretrieve(url, dest)
    except Exception:
        # Fallback to authenticated `gh api` (for private repos or newly pushed blobs)
        res = subprocess.run(
            ["gh", "api", f"repos/{owner}/{repo}/contents/{urllib.parse.quote(rel)}?ref={branch}",
             "-H", "Accept: application/vnd.github.raw+json"],
            check=True, capture_output=True,
        )
        dest.write_bytes(res.stdout)
    return dest


def convert_image_webp(src: Path, dest: Path, max_width: int = 1400, quality: int = 82) -> tuple[int, int]:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im)
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGB")
        if im.width > max_width:
            h = max(1, round(im.height * (max_width / im.width)))
            im = im.resize((max_width, h), Image.Resampling.LANCZOS)
        im.save(dest, "WEBP", quality=quality, method=6)
        return im.width, im.height


def extract_poster(video_path: Path, poster_dest: Path, duration: float):
    ts = min(3.0, max(0.3, duration * 0.2)) if duration > 0 else 0.5
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_png = Path(tf.name)
    try:
        run([
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{ts:.2f}", "-i", str(video_path),
            "-frames:v", "1", str(tmp_png),
        ], check=False)
        if not tmp_png.exists() or tmp_png.stat().st_size == 0:
            run([
                "ffmpeg", "-y", "-v", "error",
                "-i", str(video_path), "-frames:v", "1", str(tmp_png),
            ])
        return convert_image_webp(tmp_png, poster_dest, max_width=1280, quality=80)
    finally:
        tmp_png.unlink(missing_ok=True)


def transcode_video(
    src: Path,
    dest: Path,
    max_width: int = 1280,
    crf: int = 24,
    keep_audio: bool = True,
    speed: float = 1.0,
    max_bytes: int = MAX_VIDEO_BYTES,
) -> dict:
    dest.parent.mkdir(parents=True, exist_ok=True)
    is_gif = src.suffix.lower() == ".gif"
    src_info = probe(src)
    # Timelapses drop audio cleanly; 1x videos keep audio when present
    has_audio = src_info["hasAudio"] and keep_audio and not is_gif and speed <= 1.01

    if max_bytes > MAX_VIDEO_BYTES:
        # Tier 2 full 1x HD Release ladder
        attempts = [
            (max_width, crf, 30),
            (min(max_width, 1280), max(crf + 3, 29), 24),
            (min(max_width, 960), max(crf + 5, 31), 24),
        ]
    else:
        # Tier 1 / Timelapse git-committed ladder (<= 14.8 MB)
        attempts = [
            (max_width, crf, 30),
            (min(max_width, 1280), max(crf + 3, 27), 24),
            (min(max_width, 960), max(crf + 6, 30), 24),
            (min(max_width, 854), 32, 20),
            (min(max_width, 720), 34, 18),
        ]

    for mw, c, fps in attempts:
        filters = []
        if speed > 1.01:
            filters.append(f"setpts=PTS/{speed:.4f}")
        filters.append(f"scale='min({mw},iw)':-2:flags=lanczos")
        filters.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")
        if not is_gif:
            if speed > 1.01:
                filters.append(f"fps={fps}")
            else:
                filters.append(f"fps='min({fps},source_fps)'")
        vf = ",".join(filters)

        cmd = [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(src),
            "-vf", vf,
            "-c:v", "libx264", "-profile:v", "high", "-level", "4.1",
            "-pix_fmt", "yuv420p", "-crf", str(c), "-preset", "medium",
            "-movflags", "+faststart",
        ]
        if has_audio:
            cmd += ["-c:a", "aac", "-b:a", "96k", "-ac", "2"]
        else:
            cmd += ["-an"]
        cmd.append(str(dest))
        run(cmd)
        if dest.stat().st_size <= max_bytes:
            break

    return probe(dest)


def transcode_stereo(left: Path, right: Path, dest: Path, max_width: int = 1280) -> dict:
    dest.parent.mkdir(parents=True, exist_ok=True)
    half = max_width // 2
    vf = f"[0:v]scale={half}:-2,pad=iw:ih[l];[1:v]scale={half}:-2[r];[l][r]hstack=inputs=2,scale=trunc(iw/2)*2:trunc(ih/2)*2"
    run([
        "ffmpeg", "-y", "-v", "error",
        "-i", str(left), "-i", str(right),
        "-filter_complex", vf,
        "-c:v", "libx264", "-profile:v", "high", "-level", "4.1",
        "-pix_fmt", "yuv420p", "-crf", "24", "-preset", "medium",
        "-movflags", "+faststart", "-an",
        str(dest),
    ])
    return probe(dest)


def build_carla_timelapse(item: dict, out_dir: Path, cache_dir: Path, owner: str = DEFAULT_OWNER) -> list[dict]:
    repo, branch, prefix = item["repo"], item["branch"], item["prefix"]
    p = run(["gh", "api", f"repos/{owner}/{repo}/git/trees/{branch}?recursive=1"])
    paths = sorted(
        x["path"] for x in json.loads(p.stdout).get("tree", [])
        if x.get("type") == "blob" and x["path"].startswith(prefix) and x["path"].lower().endswith(".png")
    )
    if not paths:
        return []
    n = min(item.get("sample_count", 30), len(paths))
    step = max(1, len(paths) // n)
    selected = paths[::step][:n]

    frames_dir = cache_dir / "carla_frames"
    frames_dir.mkdir(parents=True, exist_ok=True)
    for idx, rel in enumerate(selected):
        dst = frames_dir / f"frame_{idx:03d}.png"
        if not dst.exists() or dst.stat().st_size == 0:
            url = f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{urllib.parse.quote(rel)}"
            urllib.request.urlretrieve(url, dst)

    vid_dest = out_dir / item["out"]
    run([
        "ffmpeg", "-y", "-v", "error",
        "-framerate", str(item.get("fps", 6)),
        "-i", str(frames_dir / "frame_%03d.png"),
        "-vf", "scale='min(1280,iw)':-2:flags=lanczos,scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v", "libx264", "-profile:v", "high", "-level", "4.1",
        "-pix_fmt", "yuv420p", "-crf", "23", "-preset", "medium",
        "-movflags", "+faststart", "-an",
        str(vid_dest),
    ])
    info = probe(vid_dest)
    poster_name = Path(item["out"]).stem + ".poster.webp"
    extract_poster(vid_dest, out_dir / poster_name, info["duration"])

    still_dest = out_dir / item["still_out"]
    sw, sh = convert_image_webp(frames_dir / f"frame_{len(selected)//2:03d}.png", still_dest)
    return [
        {
            "type": "video",
            "src": item["out"],
            "poster": poster_name,
            "title": item["title"],
            "width": info["width"],
            "height": info["height"],
            "duration": info["duration"],
            "hasAudio": False,
        },
        {
            "type": "image",
            "src": item["still_out"],
            "title": item["still_title"],
            "width": sw,
            "height": sh,
        },
    ]


def process_repo(repo_key: str, cfg: dict, local_demo_root: Path, stage_root: Path, cache_dir: Path, force: bool = False):
    owner, repo_name = parse_repo_key(repo_key, cfg)
    branch = cfg["branch"]
    slug = stage_slug(owner, repo_name)
    out_dir = stage_root / slug / "assets" / "portfolio"
    rel_vid_dir = stage_root / slug / "release_videos"
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest_items = []

    for item in cfg.get("items", []):
        kind = item["type"]

        # In-place repo file reference (ZERO duplication!)
        if item.get("repoPath"):
            rel_path = item["repoPath"].lstrip("/")
            cached = fetch_github_blob(owner, repo_name, branch, rel_path, cache_dir)
            if kind == "video":
                info = probe(cached)
                poster_name = item.get("poster") or (Path(rel_path).stem + ".poster.webp")
                poster_path = out_dir / poster_name
                if not poster_path.exists() or force:
                    extract_poster(cached, poster_path, info["duration"])
                entry = {
                    "type": "video",
                    "repoPath": rel_path,
                    "poster": poster_name,
                    "title": item["title"],
                    "width": info["width"],
                    "height": info["height"],
                    "duration": info["duration"],
                    "hasAudio": info["hasAudio"],
                }
                if item.get("fit"):
                    entry["fit"] = item["fit"]
                manifest_items.append(entry)
                print(f"  [REF-VID] {owner}/{repo_name}/{rel_path} -> in-place ({info['size']/1048576:.2f} MB, {info['width']}x{info['height']}, {info['duration']}s) + {poster_name}")
            else:
                with Image.open(cached) as im:
                    im = ImageOps.exif_transpose(im)
                    w, h = im.size
                entry = {
                    "type": "image",
                    "repoPath": rel_path,
                    "title": item["title"],
                    "width": w,
                    "height": h,
                }
                if item.get("fit"):
                    entry["fit"] = item["fit"]
                manifest_items.append(entry)
                print(f"  [REF-IMG] {owner}/{repo_name}/{rel_path} -> in-place ({w}x{h})")
            continue

        if kind == "video":
            out_path = out_dir / item["out"]
            poster_name = Path(item["out"]).stem + ".poster.webp"
            poster_path = out_dir / poster_name
            speed = float(item.get("speed", 1.0))
            src = None

            if not out_path.exists() or force:
                src = fetch_source(item["source"], local_demo_root, cache_dir, default_owner=owner)
                info = transcode_video(
                    src, out_path,
                    max_width=item.get("max_width", 1280),
                    crf=item.get("crf", 24),
                    keep_audio=item.get("keep_audio", True),
                    speed=speed,
                    max_bytes=MAX_VIDEO_BYTES,
                )
                extract_poster(out_path, poster_path, info["duration"])
            else:
                info = probe(out_path)
                if not poster_path.exists():
                    extract_poster(out_path, poster_path, info["duration"])

            entry = {
                "type": "video",
                "src": item["out"],
                "poster": poster_name,
                "title": item["title"],
                "width": info["width"],
                "height": info["height"],
                "duration": info["duration"],
                "hasAudio": info["hasAudio"],
            }
            if speed > 1.01:
                entry["speedFactor"] = int(speed) if speed.is_integer() else round(speed, 1)
            if item.get("fit"):
                entry["fit"] = item["fit"]

            # Tier 2: Full uncut 1x HD output for GitHub Release (`portfolio-media`)
            if item.get("full_release"):
                full_name = item.get("full_out") or (Path(item["out"]).stem.replace("_timelapse", "") + "_full_1x.mp4")
                full_path = rel_vid_dir / full_name
                if not full_path.exists() or force:
                    if src is None:
                        src = fetch_source(item["source"], local_demo_root, cache_dir, default_owner=owner)
                    full_info = transcode_video(
                        src, full_path,
                        max_width=item.get("full_max_width", 1280),
                        crf=item.get("full_crf", 26),
                        keep_audio=item.get("keep_audio", True),
                        speed=1.0,
                        max_bytes=MAX_RELEASE_VIDEO_BYTES,
                    )
                else:
                    full_info = probe(full_path)
                entry["fullAsset"] = full_name
                entry["fullDuration"] = full_info["duration"]
                entry["fullSizeBytes"] = full_info["size"]
                print(f"  [REL-HD]  {owner}/{repo_name}/{full_name} -> {full_info['size']/1048576:.2f} MB ({full_info['width']}x{full_info['height']}, {full_info['duration']}s)")

            manifest_items.append(entry)
            spd_tag = f" {speed:g}x" if speed > 1.01 else ""
            print(f"  [VID]     {owner}/{repo_name}/{item['out']} -> {info['size']/1048576:.2f} MB ({info['width']}x{info['height']}, {info['duration']}s{spd_tag}, {info['codec']}/{info['pix_fmt']})")

        elif kind == "stereo_video":
            out_path = out_dir / item["out"]
            poster_name = Path(item["out"]).stem + ".poster.webp"
            poster_path = out_dir / poster_name
            if not out_path.exists() or force:
                l_src = fetch_source(item["left"], local_demo_root, cache_dir, default_owner=owner)
                r_src = fetch_source(item["right"], local_demo_root, cache_dir, default_owner=owner)
                info = transcode_stereo(l_src, r_src, out_path, max_width=item.get("max_width", 1280))
                extract_poster(out_path, poster_path, info["duration"])
            else:
                info = probe(out_path)
            manifest_items.append({
                "type": "video",
                "src": item["out"],
                "poster": poster_name,
                "title": item["title"],
                "width": info["width"],
                "height": info["height"],
                "duration": info["duration"],
                "hasAudio": False,
            })
            print(f"  [STR]     {owner}/{repo_name}/{item['out']} -> {info['size']/1048576:.2f} MB ({info['width']}x{info['height']}, {info['duration']}s)")

        elif kind == "image":
            out_path = out_dir / item["out"]
            if not out_path.exists() or force:
                src = fetch_source(item["source"], local_demo_root, cache_dir, default_owner=owner)
                w, h = convert_image_webp(src, out_path)
            else:
                with Image.open(out_path) as im:
                    w, h = im.size
            entry = {
                "type": "image",
                "src": item["out"],
                "title": item["title"],
                "width": w,
                "height": h,
            }
            if item.get("fit"):
                entry["fit"] = item["fit"]
            manifest_items.append(entry)
            print(f"  [IMG]     {owner}/{repo_name}/{item['out']} -> {out_path.stat().st_size/1024:.0f} KB ({w}x{h})")

        elif kind == "carla_timelapse":
            entries = build_carla_timelapse(item, out_dir, cache_dir, owner=owner)
            manifest_items.extend(entries)
            for e in entries:
                fp = out_dir / e["src"]
                print(f"  [CAR]     {owner}/{repo_name}/{e['src']} -> {fp.stat().st_size/1048576:.2f} MB ({e['width']}x{e['height']})")

    if manifest_items:
        manifest = {
            "schemaVersion": 2,
            "owner": owner,
            "repo": repo_name,
            "updatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "items": manifest_items,
        }
        (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--stage-dir", default=str(DEFAULT_STAGE))
    ap.add_argument("--repo", action="append", help="Process only specified repo key(s); repeatable")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    local_demo_root = Path(cfg["local_demo_root"])
    stage_root = Path(args.stage_dir)
    cache_dir = stage_root / "_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)

    targets = args.repo if args.repo else list(cfg["repos"].keys())
    for repo_key in targets:
        rcfg = cfg["repos"][repo_key]
        if not rcfg.get("items"):
            continue
        print(f"=== Preparing {repo_key} ===")
        process_repo(repo_key, rcfg, local_demo_root, stage_root, cache_dir, force=args.force)


if __name__ == "__main__":
    main()
