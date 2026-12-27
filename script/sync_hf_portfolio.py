#!/usr/bin/env python3
"""Build-time Hugging Face Hub metadata sync for thippeswammy.github.io.

Zero-dependency Python 3 script that refreshes `data/hf_live.json` from
Hugging Face's official public REST API (`models`, `datasets`, `collections`)
while preserving custom portfolio metadata (`summary`, `portfolioAnchor`,
`snippet`, `spaceUrl`, `username`) and falling back gracefully per-endpoint.
"""
from __future__ import annotations

import argparse
import copy
import datetime
import hashlib
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT_JSON = ROOT / "data" / "hf_live.json"
HF_API_BASE = "https://huggingface.co/api"

NOISY_TAG_PREFIXES = (
    "region:",
    "license:",
    "language:",
    "size_categories:",
    "task_categories:",
    "dataset:",
)
NOISY_EXACT_TAGS = {"en", "model-index"}


def _fetch_json(url: str, timeout: int = 15, retries: int = 3) -> dict | None:
    headers = {
        "User-Agent": "thippeswammy-portfolio-hf-sync",
        "Accept": "application/json",
    }
    for attempt in range(retries):
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8")
            data = json.loads(raw)
            return data if isinstance(data, dict) else None
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 404, 429):
                print(f"  [WARN] HF API HTTP {e.code} for {url}; using baseline")
                return None
            if e.code >= 500 and attempt < retries - 1:
                time.sleep(1.5 * (attempt + 1))
                continue
            print(f"  [WARN] HF API HTTP {e.code} for {url}; using baseline")
            return None
        except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError) as e:
            if attempt < retries - 1:
                time.sleep(1.5 * (attempt + 1))
                continue
            print(f"  [WARN] HF API error ({e}) for {url}; using baseline")
            return None
    return None


def _clean_tags(raw_tags: list | None, pipeline_tag: str | None, fallback: list) -> list[str]:
    if not isinstance(raw_tags, list):
        return list(fallback or [])
    cleaned: list[str] = []
    seen: set[str] = set()
    pt_lower = (pipeline_tag or "").lower()
    for tag in raw_tags:
        if not isinstance(tag, str):
            continue
        t = tag.strip()
        if not t:
            continue
        tl = t.lower()
        if tl in NOISY_EXACT_TAGS or (pt_lower and tl == pt_lower):
            continue
        if any(tl.startswith(p) for p in NOISY_TAG_PREFIXES):
            continue
        if tl not in seen:
            seen.add(tl)
            cleaned.append(t)
        if len(cleaned) >= 6:
            break
    return cleaned if cleaned else list(fallback or [])


def _extract_license(api_data: dict, fallback: str | None) -> str | None:
    card = api_data.get("cardData")
    if isinstance(card, dict) and card.get("license"):
        return str(card["license"])
    for tag in api_data.get("tags") or []:
        if isinstance(tag, str) and tag.startswith("license:"):
            return tag.split(":", 1)[1]
    return fallback


def _hf_item_url(item_id: str, item_type: str) -> str:
    if item_type == "dataset":
        return f"https://huggingface.co/datasets/{item_id}"
    if item_type == "space":
        return f"https://huggingface.co/spaces/{item_id}"
    return f"https://huggingface.co/{item_id}"


def sync_hf_doc(baseline: dict, timeout: int = 15) -> dict:
    doc = copy.deepcopy(baseline)
    prev_summary = dict(doc.get("summary") or {})
    repos_out: list[dict] = []

    for repo in doc.get("repos") or []:
        entry = copy.deepcopy(repo)
        rid = entry.get("id")
        kind = entry.get("kind", "model")
        if not rid:
            repos_out.append(entry)
            continue

        encoded_id = urllib.parse.quote(rid, safe="/")
        endpoint = f"{HF_API_BASE}/datasets/{encoded_id}" if kind == "dataset" else f"{HF_API_BASE}/models/{encoded_id}"
        api_data = _fetch_json(endpoint, timeout=timeout)
        if api_data:
            card = api_data.get("cardData") if isinstance(api_data.get("cardData"), dict) else {}
            if isinstance(api_data.get("downloads"), (int, float)):
                entry["downloads"] = int(api_data["downloads"])
            if isinstance(api_data.get("likes"), (int, float)):
                entry["likes"] = int(api_data["likes"])

            if kind == "dataset":
                pt = api_data.get("pipeline_tag")
                if not pt and isinstance(card.get("task_categories"), list) and card["task_categories"]:
                    pt = card["task_categories"][0]
                entry["pipelineTag"] = pt if pt is not None else entry.get("pipelineTag")
            else:
                if "pipeline_tag" in api_data:
                    entry["pipelineTag"] = api_data.get("pipeline_tag") or card.get("pipeline_tag")

            entry["license"] = _extract_license(api_data, entry.get("license"))
            entry["tags"] = _clean_tags(api_data.get("tags"), entry.get("pipelineTag"), entry.get("tags") or [])
            if api_data.get("lastModified"):
                entry["lastModified"] = api_data["lastModified"]
            print(f"  [HF] {kind:7s} {rid:42s} | dl={entry.get('downloads', 0):4d} | likes={entry.get('likes', 0)}")
        else:
            print(f"  [KEEP] {kind:7s} {rid:40s} | kept baseline metrics")

        repos_out.append(entry)

    cols_out: list[dict] = []
    space_ids: set[str] = set()
    for col in doc.get("collections") or []:
        c_entry = copy.deepcopy(col)
        slug = c_entry.get("slug")
        if slug:
            encoded_slug = urllib.parse.quote(slug, safe="/")
            c_api = _fetch_json(f"{HF_API_BASE}/collections/{encoded_slug}", timeout=timeout)
            if c_api:
                if c_api.get("title"):
                    c_entry["title"] = c_api["title"]
                if c_api.get("description") is not None:
                    c_entry["description"] = c_api["description"]
                if isinstance(c_api.get("items"), list):
                    items_out = []
                    for it in c_api["items"]:
                        iid = it.get("id")
                        itype = it.get("type") or "model"
                        if not iid:
                            continue
                        items_out.append({
                            "id": iid,
                            "type": itype,
                            "url": _hf_item_url(iid, itype),
                        })
                    if items_out:
                        c_entry["items"] = items_out
                print(f"  [HF] col     {slug[:42]:42s} | items={len(c_entry.get('items', []))}")
            else:
                print(f"  [KEEP] col     {slug[:40]:40s} | kept baseline collection")

        for it in c_entry.get("items") or []:
            if it.get("type") == "space" and it.get("id"):
                space_ids.add(it["id"])
        cols_out.append(c_entry)

    model_cnt = sum(1 for r in repos_out if r.get("kind") != "dataset")
    dataset_cnt = sum(1 for r in repos_out if r.get("kind") == "dataset")
    total_downloads = sum(int(r.get("downloads") or 0) for r in repos_out)
    total_likes = sum(int(r.get("likes") or 0) for r in repos_out)

    summary = {
        "models": model_cnt,
        "datasets": dataset_cnt,
    }
    if "spaces" in prev_summary or space_ids:
        summary["spaces"] = len(space_ids) if space_ids else int(prev_summary.get("spaces") or 0)
    summary["collections"] = len(cols_out)
    summary["downloads"] = total_downloads
    summary["likes"] = total_likes

    now_dt = datetime.datetime.now(datetime.timezone.utc)
    now_iso_z = now_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    now_iso_offset = now_dt.replace(microsecond=0).isoformat()

    payload_core = {
        "username": doc.get("username", "Thippeswammy"),
        "spaceUrl": doc.get("spaceUrl", ""),
        "summary": summary,
        "repos": repos_out,
        "collections": cols_out,
    }
    payload_hash = hashlib.sha256(
        json.dumps(payload_core, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()[:8]

    return {
        "_meta": {
            "schemaVersion": 3,
            "source": "hf-api-sync",
            "generatedAt": now_iso_z,
            "hash": payload_hash,
        },
        "updatedAt": now_iso_offset,
        "username": payload_core["username"],
        "spaceUrl": payload_core["spaceUrl"],
        "summary": summary,
        "repos": repos_out,
        "collections": cols_out,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default=str(DEFAULT_OUT_JSON), help="Path to data/hf_live.json")
    ap.add_argument("--timeout", type=int, default=15, help="Per-request HTTP timeout in seconds")
    args = ap.parse_args()

    out_path = Path(args.out)
    if not out_path.exists():
        print(f"ERROR: baseline {out_path} does not exist.", file=sys.stderr)
        sys.exit(1)

    try:
        baseline = json.loads(out_path.read_text(encoding="utf-8"))
    except Exception as e:
        print(f"ERROR: failed to read {out_path}: {e}", file=sys.stderr)
        sys.exit(1)

    result = sync_hf_doc(baseline, timeout=args.timeout)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(out_path.suffix + ".tmp")
    tmp_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    tmp_path.replace(out_path)
    print(f"Wrote {out_path} (hash={result['_meta']['hash']}, downloads={result['summary']['downloads']}, likes={result['summary']['likes']})")


if __name__ == "__main__":
    main()
