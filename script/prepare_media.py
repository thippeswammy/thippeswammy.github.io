#!/usr/bin/env python3
"""Standardize active portfolio project media into web-ready assets/portfolio/ bundles.

Converts:
  - Videos/GIFs -> H.264 (yuv420p, +faststart, <= 15 MB) + .poster.webp
  - Images      -> WebP (max 1400px, quality 82, EXIF oriented)
  - Stereo AVIs -> Side-by-side H.264 MP4 + .poster.webp
  - CARLA PNGs  -> Smooth H.264 timelapse MP4 + WebP still

Emits per-repo assets/portfolio/manifest.json ready for publishing to each repo's default branch.
"""
import argparse
import datetime
import json
import os
import shutil
import subprocess
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "script" / "media_sources.json"
DEFAULT_STAGE = Path("/home/thippeswamy/.gemini/antigravity/brain/37139bb5-8109-488a-af45-312c03fb283d/scratch/staged_media")
MAX_VIDEO_BYTES = 14_800_000  # stay safely under 15 MB per video


def run(cmd, check=True):
    return subprocess.run(cmd, check=check, capture_output=True, text=True)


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


def fetch_source(spec: str, local_root: Path, cache_dir: Path) -> Path:
    if spec.startswith("local:"):
        p = local_root / spec[len("local:"):]
        if not p.exists():
            raise FileNotFoundError(f"Missing local source: {p}")
        return p
    if spec.startswith("github:"):
        # github:Repo/branch/path/to/file
        rest = spec[len("github:"):]
        parts = rest.split("/", 2)
        repo, branch, rel = parts[0], parts[1], parts[2]
        dest = cache_dir / repo / rel
        if dest.exists() and dest.stat().st_size > 0:
            return dest
        dest.parent.mkdir(parents=True, exist_ok=True)
        url = f"https://raw.githubusercontent.com/thippeswammy/{repo}/{branch}/{urllib.parse.quote(rel)}"
        urllib.request.urlretrieve(url, dest)
        return dest
    raise ValueError(f"Unsupported source spec: {spec}")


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
    ts = min(1.5, max(0.2, duration * 0.2)) if duration > 0 else 0.5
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


def transcode_video(src: Path, dest: Path, max_width: int = 1280, crf: int = 24, keep_audio: bool = True) -> dict:
    dest.parent.mkdir(parents=True, exist_ok=True)
    is_gif = src.suffix.lower() == ".gif"
    src_info = probe(src)
    has_audio = src_info["hasAudio"] and keep_audio and not is_gif

    attempts = [
        (max_width, crf, 30),
        (min(max_width, 1280), max(crf + 3, 27), 24),
        (min(max_width, 960), max(crf + 6, 30), 24),
        (min(max_width, 854), 32, 20),
    ]
    for mw, c, fps in attempts:
        vf = f"scale='min({mw},iw)':-2:flags=lanczos,scale=trunc(iw/2)*2:trunc(ih/2)*2,fps='min({fps},source_fps)'"
        if is_gif:
            vf = f"scale='min({mw},iw)':-2:flags=lanczos,scale=trunc(iw/2)*2:trunc(ih/2)*2"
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
        if dest.stat().st_size <= MAX_VIDEO_BYTES:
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


def build_carla_timelapse(item: dict, out_dir: Path, cache_dir: Path) -> list[dict]:
    repo, branch, prefix = item["repo"], item["branch"], item["prefix"]
    p = run(["gh", "api", f"repos/thippeswammy/{repo}/git/trees/{branch}?recursive=1"])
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
            url = f"https://raw.githubusercontent.com/thippeswammy/{repo}/{branch}/{urllib.parse.quote(rel)}"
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


def process_repo(repo_name: str, cfg: dict, local_demo_root: Path, stage_root: Path, cache_dir: Path, force: bool = False):
    out_dir = stage_root / repo_name / "assets" / "portfolio"
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest_items = []

    for item in cfg.get("items", []):
        kind = item["type"]
        if kind == "video":
            out_path = out_dir / item["out"]
            poster_name = Path(item["out"]).stem + ".poster.webp"
            poster_path = out_dir / poster_name
            if not out_path.exists() or force:
                src = fetch_source(item["source"], local_demo_root, cache_dir)
                info = transcode_video(src, out_path, max_width=item.get("max_width", 1280), crf=item.get("crf", 24))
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
            if item.get("fit"):
                entry["fit"] = item["fit"]
            manifest_items.append(entry)
            print(f"  [VID] {repo_name}/{item['out']} -> {info['size']/1048576:.2f} MB ({info['width']}x{info['height']}, {info['duration']}s, {info['codec']}/{info['pix_fmt']})")

        elif kind == "stereo_video":
            out_path = out_dir / item["out"]
            poster_name = Path(item["out"]).stem + ".poster.webp"
            poster_path = out_dir / poster_name
            if not out_path.exists() or force:
                l_src = fetch_source(item["left"], local_demo_root, cache_dir)
                r_src = fetch_source(item["right"], local_demo_root, cache_dir)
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
            print(f"  [STR] {repo_name}/{item['out']} -> {info['size']/1048576:.2f} MB ({info['width']}x{info['height']}, {info['duration']}s)")

        elif kind == "image":
            out_path = out_dir / item["out"]
            if not out_path.exists() or force:
                src = fetch_source(item["source"], local_demo_root, cache_dir)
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
            print(f"  [IMG] {repo_name}/{item['out']} -> {out_path.stat().st_size/1024:.0f} KB ({w}x{h})")

        elif kind == "carla_timelapse":
            entries = build_carla_timelapse(item, out_dir, cache_dir)
            manifest_items.extend(entries)
            for e in entries:
                fp = out_dir / e["src"]
                print(f"  [CAR] {repo_name}/{e['src']} -> {fp.stat().st_size/1048576:.2f} MB ({e['width']}x{e['height']})")

    if manifest_items:
        manifest = {
            "schemaVersion": 1,
            "repo": repo_name,
            "updatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "items": manifest_items,
        }
        (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--stage-dir", default=str(DEFAULT_STAGE))
    ap.add_argument("--repo", help="Process only one repo")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    local_demo_root = Path(cfg["local_demo_root"])
    stage_root = Path(args.stage_dir)
    cache_dir = stage_root / "_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)

    targets = [args.repo] if args.repo else list(cfg["repos"].keys())
    for repo in targets:
        rcfg = cfg["repos"][repo]
        if not rcfg.get("items"):
            continue
        print(f"=== Preparing {repo} ===")
        process_repo(repo, rcfg, local_demo_root, stage_root, cache_dir, force=args.force)


if __name__ == "__main__":
    main()
