#!/usr/bin/env python3
"""Build-time GitHub Contribution & Organization Hub sync for thippeswammy.github.io.

Collects rich, privacy-safe GitHub profile activity via GraphQL (`contributionsCollection`
and `organizations`) and writes `data/github_activity.json`.

Security & Privacy guarantees:
  - Runs strictly server-side (GitHub Actions using PORTFOLIO_SYNC_TOKEN / GITHUB_TOKEN,
    or locally via `gh auth token`). Never embeds any token in generated output.
  - Every repository with `isPrivate == True` is dropped BEFORE serialization.
    Zero private repository names, URLs, PR titles, or issue titles are ever written.
  - Private activity is represented solely by the aggregate integer `restricted` count,
    matching GitHub's public profile behavior.
"""
from __future__ import annotations

import argparse
import copy
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORTFOLIO_PATH = ROOT / "data" / "portfolio.json"
DEFAULT_OUT_JSON = ROOT / "data" / "github_activity.json"
DEFAULT_OWNER = "thippeswammy"
ALLOWED_PORTFOLIO_OWNERS = {"thippeswammy", "GITAM-MURTI-SDVLab"}

LEVEL_MAP = {
    "NONE": "0",
    "FIRST_QUARTILE": "1",
    "SECOND_QUARTILE": "2",
    "THIRD_QUARTILE": "3",
    "FOURTH_QUARTILE": "4",
}

MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]
MONTH_SHORT = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]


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


def graphql_query(query: str, variables: dict, token: str, retries: int = 3) -> dict | None:
    if not token:
        return None
    body = json.dumps({"query": query, "variables": variables}).encode("utf-8")
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "User-Agent": "thippeswammy-portfolio-activity-sync",
    }
    for attempt in range(retries):
        req = urllib.request.Request("https://api.github.com/graphql", data=body, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            if payload.get("errors") and not payload.get("data"):
                raise RuntimeError(str(payload["errors"][0].get("message", "GraphQL error")))
            return payload.get("data")
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                print(f"  [WARN] GraphQL auth/rate error HTTP {e.code}")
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
    return None


def _is_visible_project(obj: dict) -> bool:
    if not obj:
        return False
    if obj.get("showProject") is False or obj.get("hidden") is True:
        return False
    vis = obj.get("visibility")
    if isinstance(vis, dict) and vis.get("showProject") is False:
        return False
    return True


def _repo_key_from_url(url: str) -> str | None:
    m = re.match(r"https?://github\.com/([^/?#]+)/([^/?#]+)", url or "")
    if not m:
        return None
    owner, repo = m.group(1), m.group(2)
    return f"{owner}/{repo}"


def build_portfolio_anchor_map(portfolio: dict) -> dict[str, str]:
    """Map lowercased `owner/repo` and short `repo` names to visible portfolio `#anchor` IDs."""
    anchors: dict[str, str] = {}

    def bind(repo_ref: str | None, anchor: str | None):
        if not repo_ref or not anchor:
            return
        ref = repo_ref.strip()
        if not ref:
            return
        if "/" in ref:
            anchors.setdefault(ref.lower(), anchor)
            owner, name = ref.split("/", 1)
            if owner in ALLOWED_PORTFOLIO_OWNERS:
                anchors.setdefault(name.lower(), anchor)
        else:
            anchors.setdefault(f"{DEFAULT_OWNER}/{ref}".lower(), anchor)
            anchors.setdefault(ref.lower(), anchor)

    def _slug(s: str) -> str:
        return re.sub(r"[^a-z0-9]+", "-", str(s or "").lower()).strip("-")

    def bind_group_items(groups: list[dict]):
        for g in groups:
            gid = g.get("id")
            for it in g.get("items", []):
                if not _is_visible_project(it):
                    continue
                aid = it.get("id") or (f"repo-{_slug(it['name'])}" if it.get("name") else gid)
                bind(_repo_key_from_url(it.get("url", "")) or it.get("repo"), aid)
                for r in it.get("mediaRepos", []):
                    bind(r, aid)
                for sec in it.get("repoSections", []):
                    bind(_repo_key_from_url(sec.get("url", "")), aid)
                for a in it.get("also", []):
                    if not _is_visible_project(a):
                        continue
                    bind(_repo_key_from_url(a.get("url", "")) or a.get("repo"), aid)

    for part in portfolio.get("parts", []):
        for f in part.get("featured", []):
            if not _is_visible_project(f):
                continue
            aid = f.get("id")
            bind(f.get("repo"), aid)
            for r in f.get("repos", []) + f.get("mediaRepos", []):
                bind(r, aid)
            for lnk in f.get("links", []):
                bind(_repo_key_from_url(lnk.get("url", "")), aid)
        bind_group_items(part.get("groups", []))

    bind_group_items(portfolio.get("more_work", {}).get("groups", []))

    pubs = list(portfolio.get("publications") or [])
    if portfolio.get("publication"):
        pubs.append(portfolio["publication"])
    for pub in pubs:
        if not isinstance(pub, dict) or not _is_visible_project(pub):
            continue
        pub_anchor = pub.get("id") or "publication"
        for lnk in pub.get("links", []):
            bind(_repo_key_from_url(lnk.get("url", "")), pub_anchor)
        if pub.get("repo"):
            bind(pub.get("repo"), pub_anchor)

    anchors.setdefault(f"{DEFAULT_OWNER}/{DEFAULT_OWNER}.github.io".lower(), "top")
    return anchors


def _lookup_anchor(name_with_owner: str, anchors: dict[str, str]) -> str | None:
    if not name_with_owner:
        return None
    full = name_with_owner.lower()
    if full in anchors:
        return anchors[full]
    if "/" in name_with_owner:
        owner, short = name_with_owner.split("/", 1)
        if owner in ALLOWED_PORTFOLIO_OWNERS and short.lower() in anchors:
            return anchors[short.lower()]
    return None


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


def _month_label(ym: str) -> str:
    try:
        y, m = ym.split("-")
        return f"{MONTH_NAMES[int(m) - 1]} {y}"
    except Exception:
        return ym


def _short_date(iso_ts: str) -> str:
    try:
        d = datetime.date.fromisoformat(iso_ts[:10])
        return f"{MONTH_SHORT[d.month - 1]} {d.day}, {d.year}"
    except Exception:
        return iso_ts[:10]


def _is_public_repo(repo: dict | None) -> bool:
    return bool(repo) and repo.get("isPrivate") is False


DISCOVERY_QUERY = """
query($login: String!) {
  user(login: $login) {
    login
    name
    avatarUrl
    url
    createdAt
    organizations(first: 30) {
      nodes {
        login
        name
        avatarUrl
        url
        description
      }
    }
    contributionsCollection {
      contributionYears
    }
  }
}
"""

PERIOD_QUERY = """
query($login: String!, $from: DateTime, $to: DateTime) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      startedAt
      endedAt
      totalCommitContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      totalIssueContributions
      totalRepositoryContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
      commitContributionsByRepository(maxRepositories: 100) {
        repository {
          name
          nameWithOwner
          isPrivate
          url
          description
          stargazerCount
          primaryLanguage { name color }
          owner { login avatarUrl url __typename }
        }
        contributions(first: 100) {
          totalCount
          nodes {
            occurredAt
            commitCount
          }
        }
      }
      pullRequestContributionsByRepository(maxRepositories: 50) {
        repository {
          name
          nameWithOwner
          isPrivate
          url
          description
          stargazerCount
          primaryLanguage { name color }
          owner { login avatarUrl url __typename }
        }
        contributions(first: 50) {
          totalCount
          nodes {
            occurredAt
            pullRequest {
              title
              number
              state
              merged
              url
              additions
              deletions
            }
          }
        }
      }
      issueContributionsByRepository(maxRepositories: 30) {
        repository {
          name
          nameWithOwner
          isPrivate
          url
          description
          stargazerCount
          primaryLanguage { name color }
          owner { login avatarUrl url __typename }
        }
        contributions(first: 50) {
          totalCount
          nodes {
            occurredAt
            issue {
              title
              number
              state
              url
            }
          }
        }
      }
      pullRequestReviewContributionsByRepository(maxRepositories: 30) {
        repository {
          name
          nameWithOwner
          isPrivate
          url
          description
          stargazerCount
          primaryLanguage { name color }
          owner { login avatarUrl url __typename }
        }
        contributions(first: 50) {
          totalCount
          nodes {
            occurredAt
            pullRequest {
              title
              number
              state
              url
            }
            pullRequestReview {
              state
              url
            }
          }
        }
      }
      repositoryContributions(first: 60) {
        totalCount
        nodes {
          occurredAt
          repository {
            name
            nameWithOwner
            isPrivate
            url
            description
            stargazerCount
            primaryLanguage { name color }
            owner { login avatarUrl url __typename }
          }
        }
      }
    }
  }
}
"""


def _pack_derived_calendar(start_s: str, end_s: str, count_by_date: dict[str, int]) -> dict:
    """Pack a derived daily count map (public-only or private-only) with dynamic quartile levels."""
    cur = datetime.date.fromisoformat(start_s)
    end_d = datetime.date.fromisoformat(end_s)
    counts: list[int] = []
    nonzero: list[int] = []
    while cur <= end_d:
        c = max(0, int(count_by_date.get(cur.isoformat(), 0)))
        counts.append(c)
        if c > 0:
            nonzero.append(c)
        cur += datetime.timedelta(days=1)

    if nonzero:
        s = sorted(nonzero)
        q1 = s[max(0, int(len(s) * 0.25) - 1)]
        q2 = s[max(0, int(len(s) * 0.50) - 1)]
        q3 = s[max(0, int(len(s) * 0.75) - 1)]
    else:
        q1 = q2 = q3 = 1

    levels: list[str] = []
    for c in counts:
        if c <= 0:
            levels.append("0")
        elif c <= q1:
            levels.append("1")
        elif c <= q2:
            levels.append("2")
        elif c <= q3:
            levels.append("3")
        else:
            levels.append("4")

    return {
        "total": sum(counts),
        "from": start_s,
        "to": end_s,
        "counts": ",".join(str(c) for c in counts),
        "levels": "".join(levels),
    }


def _extract_period(
    cc: dict,
    anchors: dict[str, str],
    org_registry: dict[str, dict],
    member_org_logins: set[str],
    owner_login: str,
) -> dict | None:
    if not cc:
        return None

    cal = cc.get("contributionCalendar") or {}
    flat_days = [d for w in cal.get("weeks", []) for d in w.get("contributionDays", [])]
    cal_packed = _pack_calendar_days(int(cal.get("totalContributions", 0)), flat_days)
    if not cal_packed:
        return None

    all_day_counts: dict[str, int] = {}
    for d in flat_days:
        dt = d.get("date")
        if dt:
            all_day_counts[dt] = int(d.get("contributionCount", 0) or 0)
    public_day_counts: dict[str, int] = defaultdict(int)

    repo_map: dict[str, dict] = {}
    events: list[dict] = []

    def register_owner(owner_node: dict | None):
        if not owner_node or not owner_node.get("login"):
            return
        login = owner_node["login"]
        otype = owner_node.get("__typename", "User")
        if login == owner_login:
            return
        if login not in org_registry:
            kind = "member" if login in member_org_logins else ("oss" if otype == "Organization" else "external")
            org_registry[login] = {
                "login": login,
                "name": login,
                "kind": kind,
                "ownerType": otype,
                "avatarUrl": owner_node.get("avatarUrl") or "",
                "url": owner_node.get("url") or f"https://github.com/{login}",
                "description": "",
            }

    def ensure_repo(repo_node: dict) -> dict:
        nwo = repo_node["nameWithOwner"]
        owner_node = repo_node.get("owner") or {}
        register_owner(owner_node)
        if nwo not in repo_map:
            lang = repo_node.get("primaryLanguage") or {}
            anchor = _lookup_anchor(nwo, anchors)
            repo_map[nwo] = {
                "nameWithOwner": nwo,
                "owner": owner_node.get("login") or nwo.split("/", 1)[0],
                "ownerType": owner_node.get("__typename") or "User",
                "name": repo_node.get("name") or nwo.split("/", 1)[-1],
                "url": repo_node.get("url") or f"https://github.com/{nwo}",
                "description": (repo_node.get("description") or "").strip()[:160],
                "language": lang.get("name") or "",
                "languageColor": lang.get("color") or "#94a3b8",
                "stars": int(repo_node.get("stargazerCount") or 0),
                "commits": 0,
                "prs": 0,
                "reviews": 0,
                "issues": 0,
                "portfolioAnchor": anchor or "",
            }
        return repo_map[nwo]

    # 1. Public Commits — cluster per (month, owner) so rolling stack stays readable & expandable
    monthly_commits: dict[tuple[str, str], dict[str, int]] = defaultdict(lambda: defaultdict(int))
    monthly_dates: dict[tuple[str, str], list[str]] = defaultdict(list)

    for grp in cc.get("commitContributionsByRepository") or []:
        repo = grp.get("repository")
        if not _is_public_repo(repo):
            continue
        rec = ensure_repo(repo)
        contribs = grp.get("contributions") or {}
        tot = int(contribs.get("totalCount") or 0)
        rec["commits"] += tot
        nodes = contribs.get("nodes") or []
        accounted = 0
        for n in nodes:
            occ = (n.get("occurredAt") or "")[:10]
            cc_cnt = int(n.get("commitCount") or 0)
            if not occ or cc_cnt <= 0:
                continue
            public_day_counts[occ] += cc_cnt
            ym = occ[:7]
            key = (ym, rec["owner"])
            monthly_commits[key][rec["nameWithOwner"]] += cc_cnt
            monthly_dates[key].append(occ)
            accounted += cc_cnt
        # If GraphQL pagination truncated >100 daily commit buckets, attribute remainder to latest known month
        if tot > accounted and nodes:
            occ0 = (nodes[0].get("occurredAt") or "")[:10]
            if occ0:
                monthly_commits[(occ0[:7], rec["owner"])][rec["nameWithOwner"]] += (tot - accounted)

    for (ym, org_login), repo_counts in monthly_commits.items():
        total_c = sum(repo_counts.values())
        if total_c <= 0:
            continue
        dts = sorted(monthly_dates[(ym, org_login)])
        latest_date = dts[-1] if dts else f"{ym}-01"
        sorted_brk = sorted(repo_counts.items(), key=lambda kv: (-kv[1], kv[0].lower()))
        top_repo = sorted_brk[0][0]
        repo_n = len(sorted_brk)
        if repo_n == 1:
            title = f"Pushed {total_c:,} {'commit' if total_c == 1 else 'commits'} to {top_repo.split('/', 1)[-1]}"
        else:
            scope_lbl = org_login if org_login != owner_login else f"{repo_n} repositories"
            title = (
                f"Pushed {total_c:,} commits across {repo_n} {org_login} repositories"
                if org_login != owner_login
                else f"Pushed {total_c:,} commits across {scope_lbl}"
            )
        events.append({
            "id": f"cmt-{ym}-{org_login}",
            "type": "commits",
            "date": latest_date,
            "dateLabel": _short_date(latest_date) if len(dts) <= 1 else f"{_short_date(dts[0])} – {_short_date(dts[-1])}",
            "month": ym,
            "monthLabel": _month_label(ym),
            "org": org_login,
            "ownerType": repo_map[top_repo]["ownerType"],
            "repo": top_repo,
            "count": total_c,
            "title": title,
            "url": f"https://github.com/{top_repo}/commits?author={owner_login}",
            "portfolioAnchor": repo_map[top_repo]["portfolioAnchor"],
            "breakdown": [
                {
                    "repo": rn,
                    "count": rc,
                    "url": f"https://github.com/{rn}/commits?author={owner_login}",
                    "portfolioAnchor": repo_map[rn]["portfolioAnchor"],
                }
                for rn, rc in sorted_brk
            ],
        })

    # 2. Public Pull Requests
    for grp in cc.get("pullRequestContributionsByRepository") or []:
        repo = grp.get("repository")
        if not _is_public_repo(repo):
            continue
        rec = ensure_repo(repo)
        contribs = grp.get("contributions") or {}
        rec["prs"] += int(contribs.get("totalCount") or 0)
        for n in contribs.get("nodes") or []:
            pr = n.get("pullRequest") or {}
            occ = (n.get("occurredAt") or "")[:10]
            if not pr.get("url") or not occ:
                continue
            public_day_counts[occ] += 1
            state = "MERGED" if pr.get("merged") else (pr.get("state") or "OPEN")
            events.append({
                "id": f"pr-{rec['nameWithOwner']}-{pr.get('number')}",
                "type": "pr",
                "date": occ,
                "dateLabel": _short_date(occ),
                "month": occ[:7],
                "monthLabel": _month_label(occ[:7]),
                "org": rec["owner"],
                "ownerType": rec["ownerType"],
                "repo": rec["nameWithOwner"],
                "number": int(pr.get("number") or 0),
                "state": state,
                "additions": int(pr.get("additions") or 0),
                "deletions": int(pr.get("deletions") or 0),
                "title": (pr.get("title") or "").strip(),
                "url": pr["url"],
                "portfolioAnchor": rec["portfolioAnchor"],
            })

    # 3. Public Issues
    for grp in cc.get("issueContributionsByRepository") or []:
        repo = grp.get("repository")
        if not _is_public_repo(repo):
            continue
        rec = ensure_repo(repo)
        contribs = grp.get("contributions") or {}
        rec["issues"] += int(contribs.get("totalCount") or 0)
        for n in contribs.get("nodes") or []:
            iss = n.get("issue") or {}
            occ = (n.get("occurredAt") or "")[:10]
            if not iss.get("url") or not occ:
                continue
            public_day_counts[occ] += 1
            events.append({
                "id": f"iss-{rec['nameWithOwner']}-{iss.get('number')}",
                "type": "issue",
                "date": occ,
                "dateLabel": _short_date(occ),
                "month": occ[:7],
                "monthLabel": _month_label(occ[:7]),
                "org": rec["owner"],
                "ownerType": rec["ownerType"],
                "repo": rec["nameWithOwner"],
                "number": int(iss.get("number") or 0),
                "state": iss.get("state") or "OPEN",
                "title": (iss.get("title") or "").strip(),
                "url": iss["url"],
                "portfolioAnchor": rec["portfolioAnchor"],
            })

    # 4. Public Pull Request Reviews
    seen_reviews: set[str] = set()
    for grp in cc.get("pullRequestReviewContributionsByRepository") or []:
        repo = grp.get("repository")
        if not _is_public_repo(repo):
            continue
        rec = ensure_repo(repo)
        contribs = grp.get("contributions") or {}
        rec["reviews"] += int(contribs.get("totalCount") or 0)
        for n in contribs.get("nodes") or []:
            pr = n.get("pullRequest") or {}
            rv = n.get("pullRequestReview") or {}
            occ = (n.get("occurredAt") or "")[:10]
            url = rv.get("url") or pr.get("url")
            if not url or not occ:
                continue
            public_day_counts[occ] += 1
            dedup_key = f"{rec['nameWithOwner']}#{pr.get('number')}:{occ}:{rv.get('state')}"
            if dedup_key in seen_reviews:
                continue
            seen_reviews.add(dedup_key)
            events.append({
                "id": f"rev-{rec['nameWithOwner']}-{pr.get('number')}-{len(seen_reviews)}",
                "type": "review",
                "date": occ,
                "dateLabel": _short_date(occ),
                "month": occ[:7],
                "monthLabel": _month_label(occ[:7]),
                "org": rec["owner"],
                "ownerType": rec["ownerType"],
                "repo": rec["nameWithOwner"],
                "number": int(pr.get("number") or 0),
                "state": rv.get("state") or "COMMENTED",
                "title": (pr.get("title") or "").strip(),
                "url": url,
                "portfolioAnchor": rec["portfolioAnchor"],
            })

    # 5. Public Created Repositories
    pub_created = 0
    for n in (cc.get("repositoryContributions") or {}).get("nodes") or []:
        repo = n.get("repository")
        if not _is_public_repo(repo):
            continue
        pub_created += 1
        rec = ensure_repo(repo)
        occ = (n.get("occurredAt") or "")[:10]
        if not occ:
            continue
        public_day_counts[occ] += 1
        desc = rec["description"]
        title = f"Created {rec['nameWithOwner']}" + (f" — {desc}" if desc else "")
        events.append({
            "id": f"repo-{rec['nameWithOwner']}",
            "type": "repo",
            "date": occ,
            "dateLabel": _short_date(occ),
            "month": occ[:7],
            "monthLabel": _month_label(occ[:7]),
            "org": rec["owner"],
            "ownerType": rec["ownerType"],
            "repo": rec["nameWithOwner"],
            "language": rec["language"],
            "languageColor": rec["languageColor"],
            "title": title,
            "url": rec["url"],
            "portfolioAnchor": rec["portfolioAnchor"],
        })

    # Sort repositories by total public impact descending
    repos_sorted = sorted(
        repo_map.values(),
        key=lambda r: (-(r["commits"] + r["prs"] * 4 + r["reviews"] * 6 + r["issues"] * 5), -r["commits"], r["nameWithOwner"].lower()),
    )

    # Sort events newest-first, prioritizing rich milestones (reviews/issues/PRs) on ties
    type_priority = {"review": 0, "issue": 1, "pr": 2, "repo": 3, "commits": 4}
    events.sort(key=lambda e: (e["date"], -type_priority.get(e["type"], 9)), reverse=True)

    # Derive exact public-only and private-only daily calendars (zero private repo names/metadata!)
    start_s, end_s = cal_packed["from"], cal_packed["to"]
    restricted_total = int(cc.get("restrictedContributionsCount") or 0)
    private_day_counts: dict[str, int] = {}
    private_month_totals: dict[str, int] = defaultdict(int)
    private_month_days: dict[str, list[str]] = defaultdict(list)

    if restricted_total > 0:
        for dt, all_c in all_day_counts.items():
            pub_c = min(all_c, public_day_counts.get(dt, 0))
            priv_c = max(0, all_c - pub_c)
            if priv_c > 0:
                private_day_counts[dt] = priv_c
                ym = dt[:7]
                private_month_totals[ym] += priv_c
                private_month_days[ym].append(dt)

    cal_public = _pack_derived_calendar(start_s, end_s, public_day_counts)
    cal_private = _pack_derived_calendar(start_s, end_s, private_day_counts)

    # Anonymous monthly private contribution milestones (matching GitHub's privacy model: counts & dates only)
    private_events: list[dict] = []
    for ym, pcnt in sorted(private_month_totals.items(), reverse=True):
        dts = sorted(private_month_days[ym])
        if pcnt <= 0 or not dts:
            continue
        day_n = len(dts)
        private_events.append({
            "id": f"priv-{ym}",
            "type": "private",
            "date": dts[-1],
            "dateLabel": _short_date(dts[-1]) if day_n == 1 else f"{_short_date(dts[0])} – {_short_date(dts[-1])}",
            "month": ym,
            "monthLabel": _month_label(ym),
            "org": "private",
            "ownerType": "Private",
            "repo": "Private repositories",
            "count": pcnt,
            "activeDays": day_n,
            "title": f"{pcnt:,} {'contribution' if pcnt == 1 else 'contributions'} in private repositories",
            "url": "",
            "portfolioAnchor": "",
        })

    totals = {
        "all": int(cal_packed["total"]),
        "public": int(cal_public["total"]),
        "commits": sum(r["commits"] for r in repos_sorted),
        "prs": sum(r["prs"] for r in repos_sorted),
        "reviews": sum(r["reviews"] for r in repos_sorted),
        "issues": sum(r["issues"] for r in repos_sorted),
        "createdRepos": pub_created,
        "restricted": restricted_total,
    }

    return {
        "from": start_s,
        "to": end_s,
        "totals": totals,
        "calendar": cal_packed,
        "calendarPublic": cal_public,
        "calendarPrivate": cal_private,
        "repos": repos_sorted,
        "events": events,
        "privateEvents": private_events,
    }


def _unpack_calendar_to_map(cal: dict | None) -> dict[str, int]:
    out: dict[str, int] = {}
    if not cal or not cal.get("from"):
        return out
    cur = datetime.date.fromisoformat(cal["from"])
    raw_counts = cal.get("counts") or ""
    parts = raw_counts.split(",") if isinstance(raw_counts, str) else list(raw_counts)
    for tok in parts:
        c = int(tok or 0)
        if c > 0:
            out[cur.isoformat()] = c
        cur += datetime.timedelta(days=1)
    return out


def _build_all_time_period(
    all_year_periods: dict[str, dict],
    created_at_iso: str,
    today_iso: str,
) -> dict | None:
    """Aggregate all disjoint calendar years from account creation to today into periods['all']."""
    if not all_year_periods:
        return None

    all_day_map: dict[str, int] = {}
    pub_day_map: dict[str, int] = {}
    priv_day_map: dict[str, int] = {}

    repo_merged: dict[str, dict] = {}
    events_seen: set[str] = set()
    all_events: list[dict] = []
    priv_events_seen: set[str] = set()
    all_priv_events: list[dict] = []

    tot_all = tot_pub = tot_commits = tot_prs = tot_reviews = tot_issues = tot_created = tot_restricted = 0

    for yr in sorted(all_year_periods.keys()):
        yp = all_year_periods[yr]
        t = yp.get("totals") or {}
        tot_all += int(t.get("all") or 0)
        tot_pub += int(t.get("public") or 0)
        tot_commits += int(t.get("commits") or 0)
        tot_prs += int(t.get("prs") or 0)
        tot_reviews += int(t.get("reviews") or 0)
        tot_issues += int(t.get("issues") or 0)
        tot_created += int(t.get("createdRepos") or 0)
        tot_restricted += int(t.get("restricted") or 0)

        all_day_map.update(_unpack_calendar_to_map(yp.get("calendar")))
        pub_day_map.update(_unpack_calendar_to_map(yp.get("calendarPublic")))
        priv_day_map.update(_unpack_calendar_to_map(yp.get("calendarPrivate")))

        for r in yp.get("repos") or []:
            nwo = r["nameWithOwner"]
            if nwo not in repo_merged:
                repo_merged[nwo] = dict(r)
            else:
                m = repo_merged[nwo]
                m["commits"] += int(r.get("commits") or 0)
                m["prs"] += int(r.get("prs") or 0)
                m["reviews"] += int(r.get("reviews") or 0)
                m["issues"] += int(r.get("issues") or 0)
                m["stars"] = max(int(m.get("stars") or 0), int(r.get("stars") or 0))
                if not m.get("language") and r.get("language"):
                    m["language"] = r["language"]
                    m["languageColor"] = r.get("languageColor") or m.get("languageColor")

        for ev in yp.get("events") or []:
            eid = ev.get("id")
            if eid and eid not in events_seen:
                events_seen.add(eid)
                all_events.append(ev)

        for pev in yp.get("privateEvents") or []:
            pid = pev.get("id")
            if pid and pid not in priv_events_seen:
                priv_events_seen.add(pid)
                all_priv_events.append(pev)

    min_year = min(int(y) for y in all_year_periods.keys())
    start_s = created_at_iso if created_at_iso and len(created_at_iso) == 10 else f"{min_year}-01-01"
    if all_day_map:
        earliest_active = min(all_day_map.keys())
        if earliest_active < start_s:
            start_s = earliest_active
    end_s = today_iso

    # Pack full-lifetime daily calendars (used for exact lifetime streaks, peak day & Sun-Sat telemetry)
    cal_all = _pack_derived_calendar(start_s, end_s, all_day_map)
    cal_all["total"] = tot_all
    cal_pub = _pack_derived_calendar(start_s, end_s, pub_day_map)
    cal_priv = _pack_derived_calendar(start_s, end_s, priv_day_map)

    # Compact Years x 12-Months matrix for All-Time Lifetime Heatmap visualization
    def build_matrix(day_map: dict[str, int]) -> list[dict]:
        by_ym: dict[str, int] = defaultdict(int)
        for dt, c in day_map.items():
            by_ym[dt[:7]] += c
        rows = []
        start_yr = int(start_s[:4])
        end_yr = int(end_s[:4])
        for y in range(end_yr, start_yr - 1, -1):
            months = [by_ym.get(f"{y}-{m:02d}", 0) for m in range(1, 13)]
            rows.append({
                "year": str(y),
                "total": sum(months),
                "months": months,
            })
        return rows

    repos_sorted = sorted(
        repo_merged.values(),
        key=lambda r: (-(r["commits"] + r["prs"] * 4 + r["reviews"] * 6 + r["issues"] * 5), -r["commits"], r["nameWithOwner"].lower()),
    )
    type_priority = {"review": 0, "issue": 1, "pr": 2, "repo": 3, "commits": 4}
    all_events.sort(key=lambda e: (e["date"], -type_priority.get(e["type"], 9)), reverse=True)
    all_priv_events.sort(key=lambda e: e["date"], reverse=True)

    return {
        "from": start_s,
        "to": end_s,
        "isAllTime": True,
        "totals": {
            "all": tot_all,
            "public": tot_pub,
            "commits": tot_commits,
            "prs": tot_prs,
            "reviews": tot_reviews,
            "issues": tot_issues,
            "createdRepos": tot_created,
            "restricted": tot_restricted,
        },
        "calendar": cal_all,
        "calendarPublic": cal_pub,
        "calendarPrivate": cal_priv,
        "matrixAll": build_matrix(all_day_map),
        "matrixPublic": build_matrix(pub_day_map),
        "matrixPrivate": build_matrix(priv_day_map),
        "repos": repos_sorted,
        "events": all_events,
        "privateEvents": all_priv_events,
    }


def _is_valid_frozen_period(period: dict | None) -> bool:
    if not isinstance(period, dict):
        return False
    cal = period.get("calendar")
    totals = period.get("totals")
    if not isinstance(cal, dict) or not isinstance(totals, dict):
        return False
    if not cal.get("from") or not cal.get("to") or cal.get("counts") is None:
        return False
    return "all" in totals


def _hydrate_frozen_period(period: dict, prev_repo_dict: dict) -> dict:
    hydrated = copy.deepcopy(period)
    repos_out: list[dict] = []
    for r in hydrated.get("repos") or []:
        rec = dict(r)
        nwo = rec.get("nameWithOwner") or rec.get("name") or ""
        meta = prev_repo_dict.get(nwo) or {}
        merged = {**meta, **rec}
        if not merged.get("owner") and "/" in nwo:
            merged["owner"] = nwo.split("/", 1)[0]
        if not merged.get("name") and "/" in nwo:
            merged["name"] = nwo.split("/", 1)[-1]
        repos_out.append(merged)
    hydrated["repos"] = repos_out
    return hydrated


def sync_activity(
    owner: str = DEFAULT_OWNER,
    token: str = "",
    portfolio_path: Path = PORTFOLIO_PATH,
    prev_doc: dict | None = None,
    force_archive: bool = False,
) -> dict | None:
    if not token:
        print("  [ACTIVITY] No GitHub token available; keeping previous github_activity.json snapshot")
        return prev_doc

    portfolio = {}
    if portfolio_path.exists():
        try:
            portfolio = json.loads(portfolio_path.read_text(encoding="utf-8"))
        except Exception:
            portfolio = {}
    anchors = build_portfolio_anchor_map(portfolio)

    disc = graphql_query(DISCOVERY_QUERY, {"login": owner}, token)
    user_node = (disc or {}).get("user")
    if not user_node:
        print("  [ACTIVITY] Discovery query failed; keeping previous snapshot")
        return prev_doc

    now = datetime.datetime.now(datetime.timezone.utc)
    cur_year = now.year
    raw_years = ((user_node.get("contributionsCollection") or {}).get("contributionYears") or [])
    years = sorted({int(y) for y in raw_years} | {cur_year}, reverse=True)

    org_registry: dict[str, dict] = {}
    member_org_logins: set[str] = set()
    for org in (user_node.get("organizations") or {}).get("nodes") or []:
        login = org.get("login")
        if not login:
            continue
        member_org_logins.add(login)
        org_registry[login] = {
            "login": login,
            "name": org.get("name") or login,
            "kind": "member",
            "ownerType": "Organization",
            "avatarUrl": org.get("avatarUrl") or "",
            "url": org.get("url") or f"https://github.com/{login}",
            "description": (org.get("description") or "").strip()[:160],
        }

    periods: dict[str, dict] = {}

    # 1. Rolling last 12 months
    last_data = graphql_query(PERIOD_QUERY, {"login": owner, "from": None, "to": None}, token)
    last_cc = ((last_data or {}).get("user") or {}).get("contributionsCollection")
    last_period = _extract_period(last_cc, anchors, org_registry, member_org_logins, owner)
    if last_period:
        periods["last"] = last_period

    prev_periods = (prev_doc or {}).get("periods") or {}
    prev_repo_dict = (prev_doc or {}).get("repoDict") or {}
    prev_org_meta = {
        o["login"]: o
        for o in ((prev_doc or {}).get("organizations") or [])
        if isinstance(o, dict) and o.get("login")
    }

    # Also collect yearly calendar summaries for the All-Time lifetime period (account created -> today)
    all_year_periods: dict[str, dict] = {}
    frozen_years: list[str] = []
    queried_years: list[str] = []
    for y in years:
        yr_key = str(y)
        prev_yp = prev_periods.get(yr_key)
        if not force_archive and y < cur_year and _is_valid_frozen_period(prev_yp):
            yp = _hydrate_frozen_period(prev_yp, prev_repo_dict)
            yp["frozen"] = True
            all_year_periods[yr_key] = yp
            periods[yr_key] = yp
            frozen_years.append(yr_key)
            for r in yp.get("repos") or []:
                ow = r.get("owner") or ""
                if ow and ow != owner and ow not in org_registry:
                    pm = prev_org_meta.get(ow) or {}
                    org_registry[ow] = {
                        "login": ow,
                        "name": pm.get("name") or ow,
                        "kind": pm.get("kind") or ("member" if ow in member_org_logins else ("oss" if r.get("ownerType") == "Organization" else "external")),
                        "ownerType": pm.get("ownerType") or r.get("ownerType") or "Organization",
                        "avatarUrl": pm.get("avatarUrl") or "",
                        "url": pm.get("url") or f"https://github.com/{ow}",
                        "description": pm.get("description") or "",
                    }
            continue

        f_iso = f"{y}-01-01T00:00:00Z"
        t_iso = now.strftime("%Y-%m-%dT23:59:59Z") if y == cur_year else f"{y}-12-31T23:59:59Z"
        y_data = graphql_query(PERIOD_QUERY, {"login": owner, "from": f_iso, "to": t_iso}, token)
        y_cc = ((y_data or {}).get("user") or {}).get("contributionsCollection")
        yp = _extract_period(y_cc, anchors, org_registry, member_org_logins, owner)
        queried_years.append(yr_key)
        if yp:
            all_year_periods[yr_key] = yp
            if y == cur_year or yp["totals"]["all"] > 1:
                if y < cur_year:
                    yp["frozen"] = True
                    frozen_years.append(yr_key)
                periods[yr_key] = yp

    if "last" not in periods:
        print("  [ACTIVITY] Failed to extract rolling period; keeping previous snapshot")
        return prev_doc

    # Build combined All-Time lifetime period (account created -> today) across all disjoint years
    created_at_iso = (user_node.get("createdAt") or "")[:10]
    today_iso = now.strftime("%Y-%m-%d")
    all_period = _build_all_time_period(all_year_periods, created_at_iso, today_iso)
    if all_period:
        periods["all"] = all_period

    # Aggregate multi-year organization stats (public only)
    org_repo_sets: dict[str, set[str]] = defaultdict(set)
    org_totals: dict[str, int] = defaultdict(int)
    for pkey, pdata in periods.items():
        if pkey in ("last", "all"):
            continue
        for r in pdata.get("repos") or []:
            ow = r["owner"]
            if ow == owner:
                continue
            org_repo_sets[ow].add(r["nameWithOwner"])
            org_totals[ow] += r["commits"] + r["prs"] + r["reviews"] + r["issues"]

    # Also ensure last-year repos are included if a rolling window spans new activity
    for r in periods["last"].get("repos") or []:
        ow = r["owner"]
        if ow != owner:
            org_repo_sets[ow].add(r["nameWithOwner"])

    organizations = []
    for login, meta in org_registry.items():
        tot = org_totals.get(login, 0)
        rcnt = len(org_repo_sets.get(login, set()))
        organizations.append({
            **meta,
            "repoCount": rcnt,
            "totalContributions": tot,
        })

    organizations.sort(key=lambda o: (-o["totalContributions"], 0 if o["kind"] == "member" else 1, o["login"].lower()))

    year_keys = sorted([k for k in periods.keys() if k not in ("last", "all")], key=int, reverse=True)
    frozen_sorted = sorted(set(frozen_years), key=int, reverse=True)
    gen_at = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    result = {
        "schemaVersion": 2,
        "generatedAt": gen_at,
        "user": {
            "login": user_node.get("login") or owner,
            "name": user_node.get("name") or owner,
            "avatarUrl": user_node.get("avatarUrl") or "",
            "url": user_node.get("url") or f"https://github.com/{owner}",
            "createdAt": created_at_iso,
        },
        "years": year_keys,
        "frozenYears": frozen_sorted,
        "organizations": organizations,
        "periods": periods,
    }
    result = compact_activity_doc(result)
    payload_hash = hashlib.sha256(
        json.dumps(result, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()[:8]
    result["_meta"] = {
        "schemaVersion": 3,
        "source": "github-graphql-sync",
        "generatedAt": gen_at,
        "hash": payload_hash,
    }
    print(
        f"  [ACTIVITY] Synced {len(periods)} periods ({', '.join(['last'] + year_keys)}), "
        f"frozen={frozen_sorted}, queried={queried_years}, "
        f"{len(organizations)} organizations, {len(periods['last']['events'])} rolling events"
    )
    return result


def compact_activity_doc(doc: dict) -> dict:
    """Normalize repeated repo metadata into top-level repoDict and mark periods.all as derivedFromYears."""
    periods = doc.get("periods") or {}
    repo_meta_keys = ("name", "owner", "url", "description", "language", "languageColor", "stars", "portfolioAnchor", "isPrivate")
    repo_dict: dict[str, dict] = dict(doc.get("repoDict") or {})

    for pk, pv in periods.items():
        if pk == "all":
            continue
        for r in pv.get("repos") or []:
            k = r.get("nameWithOwner") or r.get("name")
            if not k:
                continue
            if k not in repo_dict:
                repo_dict[k] = {mk: r[mk] for mk in repo_meta_keys if mk in r and r[mk] not in ("", None, False, 0)}
            for mk in repo_meta_keys:
                r.pop(mk, None)

    if "all" in periods and doc.get("years"):
        p_all = periods["all"]
        p_all["derivedFromYears"] = True
        p_all["repos"] = []
        p_all["events"] = []
        p_all["privateEvents"] = []

    doc["repoDict"] = repo_dict
    return doc


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--owner", default=DEFAULT_OWNER)
    ap.add_argument("--portfolio", default=str(PORTFOLIO_PATH))
    ap.add_argument("--out", default=str(DEFAULT_OUT_JSON))
    ap.add_argument("--force-archive", action="store_true", help="Re-query past calendar years instead of reusing frozen archive")
    args = ap.parse_args()

    out_path = Path(args.out)
    prev_doc = None
    if out_path.exists():
        try:
            prev_doc = json.loads(out_path.read_text(encoding="utf-8"))
        except Exception:
            prev_doc = None

    token = get_token()
    doc = sync_activity(
        owner=args.owner,
        token=token,
        portfolio_path=Path(args.portfolio),
        prev_doc=prev_doc,
        force_archive=args.force_archive,
    )
    if not doc:
        print("ERROR: unable to sync GitHub activity and no prior snapshot exists.", file=sys.stderr)
        sys.exit(1)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(out_path.suffix + ".tmp")
    tmp_path.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp_path.replace(out_path)
    print(f"Wrote {out_path} ({out_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
