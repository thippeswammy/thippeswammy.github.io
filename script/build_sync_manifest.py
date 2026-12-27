#!/usr/bin/env python3
"""Build compact `data/sync_manifest.json` with SHA-256 hashes, byte sizes & timestamps."""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = ROOT / "data"
DEFAULT_OUT_JSON = DEFAULT_DATA_DIR / "sync_manifest.json"

MANIFEST_TARGETS = [
    ("portfolio", "portfolio.json", True),
    ("layout", "layout.json", True),
    ("github_live", "github_live.json", True),
    ("github_activity", "github_activity.json", True),
    ("hf_live", "hf_live.json", True),
    ("projects_api", "projects_api.json", False),
]


def _iso_from_mtime(path: Path) -> str:
    ts = datetime.datetime.fromtimestamp(path.stat().st_mtime, tz=datetime.timezone.utc)
    return ts.strftime("%Y-%m-%dT%H:%M:%SZ")


def _extract_meta(doc: object, path: Path) -> tuple[str, object]:
    if not isinstance(doc, dict):
        return _iso_from_mtime(path), None
    meta = doc.get("_meta") if isinstance(doc.get("_meta"), dict) else {}
    gen = meta.get("generatedAt") or doc.get("generatedAt") or doc.get("updatedAt") or _iso_from_mtime(path)
    schema = meta.get("schemaVersion") if meta.get("schemaVersion") is not None else doc.get("schemaVersion")
    return str(gen), schema


def build_manifest(data_dir: Path) -> dict:
    files: dict[str, dict] = {}
    for key, filename, required in MANIFEST_TARGETS:
        fpath = data_dir / filename
        if not fpath.exists():
            if required:
                raise FileNotFoundError(f"Required data file missing: {fpath}")
            continue
        raw_bytes = fpath.read_bytes()
        file_hash = hashlib.sha256(raw_bytes).hexdigest()[:8]
        try:
            doc = json.loads(raw_bytes.decode("utf-8"))
        except Exception:
            doc = None
        gen_at, schema_ver = _extract_meta(doc, fpath)
        entry: dict[str, object] = {
            "path": f"data/{filename}",
            "hash": file_hash,
            "bytes": len(raw_bytes),
            "generatedAt": gen_at,
        }
        if schema_ver is not None:
            entry["schemaVersion"] = schema_ver
        files[key] = entry

    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {
        "schemaVersion": 3,
        "generatedAt": now_iso,
        "files": files,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data-dir", default=str(DEFAULT_DATA_DIR), help="Directory containing data JSON files")
    ap.add_argument("--out", default=str(DEFAULT_OUT_JSON), help="Output manifest path")
    args = ap.parse_args()

    data_dir = Path(args.data_dir)
    out_path = Path(args.out)
    manifest = build_manifest(data_dir)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(out_path.suffix + ".tmp")
    tmp_path.write_text(json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp_path.replace(out_path)
    print(f"Wrote {out_path} ({len(manifest['files'])} entries, {out_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
