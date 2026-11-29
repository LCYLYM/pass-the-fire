#!/usr/bin/env python3
"""把登记处（hub 仓库）的 issue 抄成永久存档：registry/seeds/<slug>.json + registry/index.json。

规则（详见 skills/pass-the-fire/references/protocol.md）：
- 一个火种 = 一个 issue，正文以 /seed 开头；一棒 = 这个 issue 下一条以 /relay 开头的评论。
- 编号只增不改：已经存进 registry 的记录，原评论后来被改、被删、issue 被关，存档都不动。
- 每条记录带 hash = sha256(上一条的 hash + 这条记录的规范 JSON)，整条链可以被任何人复算。
- issue 被关了、提醒太吵不想要了，任何人都可以新开一个 issue 当「记录者」接着记：
  正文 /seed {"slug": "...", "continues": {"head": "<存档里最后一条的 hash>"}}，之后的 /relay 评论接到同一条链上。
- 只读 issue，不关 issue、不回评论、不打标签。

用法：
  GITHUB_TOKEN=... python3 tools/registry/archive.py --repo owner/name            # GitHub
  GITCODE_TOKEN=... python3 tools/registry/archive.py --repo owner/name --host gitcode   # GitCode v5
  python3 tools/registry/archive.py --repo owner/name --dry-run                   # 只打印，不写文件
只用标准库。
"""

import argparse
import hashlib
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BLOCK = re.compile(r"^\s*/(seed|relay)\s*```(?:json)?\s*(.*?)```", re.S)
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
NODE_ID = re.compile(r"^R-\d{3,}$")
HASH = re.compile(r"^[0-9a-f]{64}$")
COMMIT_RE = re.compile(r"^[0-9a-fA-F]{7,40}$")
HOST_LABEL_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$")
URL_SEG_RE = re.compile(r"^[A-Za-z0-9._][A-Za-z0-9._-]*$")
IPV4_RE = re.compile(r"^\d+(?:\.\d+){3}$")
FORBIDDEN_URL_RE = re.compile(r"[\x00-\x1f\x7f\s@?#\\;|&$`'\"<>]")
FORBIDDEN_PATH_RE = re.compile(r"[\x00-\x1f\x7f\\;|&$`'\"<>?*]")
MAX_BODY = 20000
TEXT_LIMITS = {"title": 40, "by": 20, "wish_by": 20, "fills": 16, "quote": 40, "form": 8}


def now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def iso_ms(ts):
    if not isinstance(ts, str) or not ts.strip():
        return 0
    try:
        dt = datetime.fromisoformat(ts.strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp() * 1000)
    except ValueError:
        return 0


def canonical(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def chain_hash(prev, record):
    body = {k: v for k, v in record.items() if k != "hash"}
    return hashlib.sha256(((prev or "") + canonical(body)).encode("utf-8")).hexdigest()


def normalize_repo_url(v):
    if not isinstance(v, str):
        return None
    raw = v.strip()
    if not raw or len(raw) > 200 or not raw.startswith("https://") or FORBIDDEN_URL_RE.search(raw):
        return None
    try:
        u = urllib.parse.urlsplit(raw)
    except ValueError:
        return None
    if u.scheme != "https" or u.username or u.password or u.query or u.fragment or u.port is not None:
        return None
    host = (u.hostname or "").lower()
    if "." not in host or IPV4_RE.match(host) or ":" in host:
        return None
    if any(not HOST_LABEL_RE.match(lbl) for lbl in host.split(".")):
        return None
    segs = [seg for seg in u.path.rstrip("/").split("/") if seg]
    if len(segs) < 2:
        return None
    for seg in segs:
        if seg in (".", "..") or seg.startswith("-") or not URL_SEG_RE.match(seg):
            return None
    return raw.rstrip("/")


def clean_commit(v):
    if not isinstance(v, str):
        return None
    t = v.strip()
    return t.lower() if COMMIT_RE.match(t) else None


def clean_subpath(v):
    if not isinstance(v, str):
        return None
    t = v.strip()
    if not t or len(t) > 200 or t.startswith("/") or t.endswith("/") or t.startswith("-") or FORBIDDEN_PATH_RE.search(t):
        return None
    segs = t.split("/")
    for seg in segs:
        if not seg or seg in (".", "..") or seg.startswith("-"):
            return None
    return t


def clean_source(src):
    if not isinstance(src, dict):
        return None
    repo_url = normalize_repo_url(src.get("repo_url"))
    if not repo_url:
        return None
    out = {"repo_url": repo_url}
    commit = clean_commit(src.get("commit"))
    if commit:
        out["commit"] = commit
    sub = clean_subpath(src.get("path"))
    if sub:
        out["path"] = sub
    return out


def allocate_slug(requested, issue_number, existing):
    base = requested if isinstance(requested, str) and SLUG.match(requested) else f"seed-{issue_number}"
    if base not in existing:
        return base

    def with_suffix(suffix):
        head = base[: max(1, 48 - len(suffix))].rstrip("-") or "seed"
        return f"{head}{suffix}"

    cand = with_suffix(f"-{issue_number}")
    n = 2
    while cand in existing:
        cand = with_suffix(f"-{issue_number}-{n}")
        n += 1
    return cand


# ---------------------------------------------------------------- 平台
class GitHub:
    name = "github"

    def __init__(self, repo, token):
        self.repo, self.token = repo, token
        self.base = f"https://api.github.com/repos/{repo}"

    def get(self, url):
        req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json", "User-Agent": "pass-the-fire-archive"})
        if self.token:
            req.add_header("Authorization", f"Bearer {self.token}")
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)

    def pages(self, url):
        out = []
        for page in range(1, 101):
            sep = "&" if "?" in url else "?"
            batch = self.get(f"{url}{sep}per_page=100&page={page}")
            out += batch
            if len(batch) < 100:
                return out
        return out

    def issues(self):
        for i in self.pages(f"{self.base}/issues?state=all&sort=created&direction=asc"):
            if "pull_request" in i:
                continue
            yield {"number": i["number"], "title": i["title"], "body": i.get("body") or "", "login": (i.get("user") or {}).get("login"),
                   "state": i["state"], "created_at": i["created_at"], "url": i["html_url"]}

    def comments(self, number):
        for c in self.pages(f"{self.base}/issues/{number}/comments"):
            yield {"id": c["id"], "body": c.get("body") or "", "login": (c.get("user") or {}).get("login"), "created_at": c["created_at"], "url": c["html_url"]}


class GitCode(GitHub):
    """GitCode 开放接口（v5）。公开仓库支持匿名读取 issue、评论与提交。"""
    name = "gitcode"

    def __init__(self, repo, token):
        super().__init__(repo, token)
        self.base = f"https://api.gitcode.com/api/v5/repos/{repo}"

    def get(self, url):
        if self.token:
            url += ("&" if "?" in url else "?") + "access_token=" + urllib.parse.quote(self.token)
        req = urllib.request.Request(url, headers={"User-Agent": "pass-the-fire-archive"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)

    def issues(self):
        for i in self.pages(f"{self.base}/issues?state=all&sort=created&direction=asc"):
            yield {"number": i["number"], "title": i["title"], "body": i.get("body") or "", "login": (i.get("user") or {}).get("login"),
                   "state": i.get("state"), "created_at": i.get("created_at"), "url": i.get("html_url")}

    def comments(self, number):
        for c in self.pages(f"{self.base}/issues/{number}/comments"):
            yield {"id": c["id"], "body": c.get("body") or "", "login": (c.get("user") or {}).get("login"), "created_at": c.get("created_at"), "url": c.get("html_url")}


# ---------------------------------------------------------------- 解析：评论里的字只当数据，不执行任何东西
def parse(body):
    if len(body) > MAX_BODY:
        return None, None
    m = BLOCK.match(body)
    if not m:
        return None, None
    try:
        p = json.loads(m.group(2))
    except json.JSONDecodeError:
        return m.group(1), None
    return m.group(1), p if isinstance(p, dict) else None


def s(v, n):
    return v.strip()[:n] if isinstance(v, str) and v.strip() else None


def clean(p, login):
    """只留协议里的字段，长度截断。title 不合法的整条丢掉。"""
    title = s(p.get("title"), TEXT_LIMITS["title"])
    if not title:
        return None
    src = p.get("source") if isinstance(p.get("source"), dict) else {}
    letter = p.get("letter") if isinstance(p.get("letter"), dict) else {}
    rec = {
        "kind": "remix" if p.get("kind") == "remix" else "continue",
        "base": p.get("base") if isinstance(p.get("base"), str) and NODE_ID.match(p.get("base")) else None,
        "title": title,
        "by": s(p.get("by"), TEXT_LIMITS["by"]) or login,
        "login": login,
        "source": clean_source(src),
        "letter": {k: s(letter.get(k), 200) for k in ("at", "pit", "next") if s(letter.get(k), 200)} or None,
        "wishes": [w.strip()[:16] for w in p.get("wishes", []) if isinstance(w, str) and w.strip()][:3] if isinstance(p.get("wishes"), list) else [],
        "wish_by": s(p.get("wish_by"), TEXT_LIMITS["wish_by"]),
        "fills": s(p.get("fills"), TEXT_LIMITS["fills"]),
        "form": s(p.get("form"), TEXT_LIMITS["form"]),
        "grafts": [g for g in p.get("grafts", []) if isinstance(g, str) and NODE_ID.match(g)][:1] if isinstance(p.get("grafts"), list) else [],
    }
    return {k: v for k, v in rec.items() if v not in (None, [], {})}


# ---------------------------------------------------------------- 存档
def load(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def append(chain, rec, ref, at):
    ids = {n["id"] for n in chain["nodes"]}
    if chain["nodes"] and rec.get("base") not in ids:
        return None  # 接的那一棒不存在：不收
    rec = dict(rec)
    if not chain["nodes"]:
        rec["kind"] = "seed"
        rec.pop("base", None)
    rec["id"] = f"R-{len(chain['nodes']) + 1:03d}"
    rec["ref"] = ref
    rec["at"] = at
    rec["prev"] = chain["head"]
    rec["hash"] = chain_hash(chain["head"], rec)
    chain["nodes"].append(rec)
    chain["head"] = rec["hash"]
    return rec


def verify(chain):
    prev = None
    for n in chain["nodes"]:
        if n.get("prev") != prev or chain_hash(prev, n) != n["hash"]:
            return n["id"]
        prev = n["hash"]
    return None if prev == chain.get("head") else "head"


def archive(host, out_dir, log=print, dry_run=False):
    seeds_dir = out_dir / "seeds"
    chains = {}
    by_issue = {}
    for f in sorted(seeds_dir.glob("*.json")) if seeds_dir.exists() else []:
        c = load(f)
        bad = verify(c)
        if bad:
            raise SystemExit(f"{f} 的哈希链在 {bad} 处对不上，先查清楚再跑")
        if c.get("slug") != f.stem:
            raise SystemExit(f"{f} 的 slug ({c.get('slug')}) 与文件名 {f.stem} 不一致，先查清楚再跑")
        chains[c["slug"]] = c
        for i in c.get("issues", []):
            key = (i["host"], i["repo"], int(i["number"]))
            if key in by_issue:
                raise SystemExit(f"issue {key} 同时绑定在 {by_issue[key]['slug']} 和 {c['slug']}，先查清楚再跑")
            by_issue[key] = c
    seen = {n["ref"] for c in chains.values() for n in c["nodes"]}
    watermarks = {(i["host"], i["repo"], int(i["number"])): int(i.get("last_comment", 0))
                  for c in chains.values() for i in c.get("issues", [])}
    added = 0
    changed_slugs = set()
    host_issue_keys = set()

    # 阶段 1：发现新火种、挂载合法记录者 issue、同步 issue 状态
    for issue in host.issues():
        num = int(issue["number"])
        key = (host.name, host.repo, num)
        host_issue_keys.add(key)
        chain = by_issue.get(key)
        if chain is None:
            kind, p = parse(issue["body"])
            if kind != "seed" or p is None:
                continue
            cont = p.get("continues") if isinstance(p.get("continues"), dict) else None
            if cont:
                head = cont.get("head")
                target = next((c for c in chains.values() if isinstance(head, str) and HASH.match(head) and c.get("head") == head), None)
                if not target:
                    log(f"#{num} 要接的链找不到（head 不是当前链尾），跳过")
                    continue
                if any(i.get("state") != "closed" for i in target.get("issues", [])):
                    log(f"#{num} 前面的 issue 还开着，不能接着记，跳过")
                    continue
                chain = target
                chain["issues"].append({
                    "host": host.name, "repo": host.repo, "number": num, "role": "recorder",
                    "recorder": issue["login"], "continues": cont.get("head"),
                    "state": issue["state"], "last_comment": 0,
                })
                watermarks[key] = 0
                changed_slugs.add(chain["slug"])
                log(f"#{num} 由 {issue['login']} 接着记 {chain['slug']}")
            else:
                rec = clean(p, issue["login"])
                if not rec:
                    log(f"#{num} 的 /seed 缺 title，跳过")
                    continue
                slug = allocate_slug(p.get("slug"), num, chains)
                chain = {
                    "slug": slug,
                    "title": s(p.get("name"), 16) or s(issue["title"], 16) or rec["title"][:16],
                    "quote": s(p.get("quote"), 40),
                    "issues": [{"host": host.name, "repo": host.repo, "number": num, "role": "seed",
                                "state": issue["state"], "last_comment": 0}],
                    "nodes": [],
                    "head": None,
                }
                ref = f"{host.name}:{host.repo}#{num}"
                if ref not in seen:
                    append(chain, rec, ref, issue["created_at"])
                    seen.add(ref)
                    added += 1
                chains[slug] = chain
                watermarks[key] = 0
                changed_slugs.add(slug)
                log(f"#{num} 新火种 {slug}")
            by_issue[key] = chain
        else:
            entry = next(i for i in chain["issues"] if (i["host"], i["repo"], int(i["number"])) == key)
            if entry.get("state") != issue["state"]:
                entry["state"] = issue["state"]
                changed_slugs.add(chain["slug"])

    # 阶段 2：按链汇总所有 issue 的增量评论，遵守 last_comment 高水位线，按 (created_at, issue_number, comment_id) 全局排序
    for chain in chains.values():
        candidates = []
        new_watermarks = {}
        for entry in chain.get("issues", []):
            num = int(entry["number"])
            key = (entry["host"], entry["repo"], num)
            if key not in host_issue_keys:
                continue
            wm = watermarks.get(key, int(entry.get("last_comment", 0)))
            max_id = wm
            for c in host.comments(num):
                cid = int(c["id"])
                if cid > max_id:
                    max_id = cid
                if cid <= wm:
                    continue
                ref = f"{host.name}:{host.repo}#{num}/{cid}"
                if ref in seen:
                    continue
                candidates.append((iso_ms(c.get("created_at")), num, cid, ref, c))
            new_watermarks[key] = max_id

        candidates.sort(key=lambda item: (item[0], item[1], item[2]))
        for _, _, _, ref, c in candidates:
            if ref in seen:
                continue
            kind, p = parse(c["body"])
            if kind != "relay" or p is None:
                continue
            rec = clean(p, c["login"])
            if rec and append(chain, rec, ref, c["created_at"]):
                seen.add(ref)
                added += 1
                changed_slugs.add(chain["slug"])

        for entry in chain.get("issues", []):
            key = (entry["host"], entry["repo"], int(entry["number"]))
            if key in new_watermarks and int(entry.get("last_comment", 0)) != new_watermarks[key]:
                entry["last_comment"] = new_watermarks[key]
                changed_slugs.add(chain["slug"])

    if dry_run:
        return added

    seeds_dir.mkdir(parents=True, exist_ok=True)
    index = []
    ts = now()
    for c in sorted(chains.values(), key=lambda c: c["nodes"][0]["at"] if c["nodes"] else ""):
        if c["slug"] in changed_slugs or not c.get("archived_at"):
            c["archived_at"] = ts
        (seeds_dir / f"{c['slug']}.json").write_text(json.dumps(c, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        index.append({
            "slug": c["slug"],
            "title": c["title"],
            "count": len(c["nodes"]),
            "head": c["head"],
            "open": [int(i["number"]) for i in c["issues"] if i.get("state") == "open"],
            "issues": [
                {
                    "host": i["host"],
                    "repo": i["repo"],
                    "number": int(i["number"]),
                    "role": i.get("role", "seed"),
                    "state": i.get("state"),
                }
                for i in c["issues"]
            ],
        })
    (out_dir / "index.json").write_text(json.dumps({"seeds": index}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return added


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--repo", required=True, help="登记处仓库 owner/name")
    ap.add_argument("--host", choices=["github", "gitcode", "atomgit"], default="github")
    ap.add_argument("--out", default=str(ROOT / "registry"))
    ap.add_argument("--verify", action="store_true", help="只复算现有存档的哈希链")
    ap.add_argument("--dry-run", action="store_true", help="只打印，不写文件")
    a = ap.parse_args()
    out = Path(a.out)
    if a.verify:
        bad = [(f.name, verify(load(f))) for f in sorted((out / "seeds").glob("*.json"))]
        for name, b in bad:
            print(f"{name}: {'对得上' if not b else '在 ' + b + ' 处断了'}")
        sys.exit(1 if any(b for _, b in bad) else 0)
    is_gh = a.host == "github"
    token = os.environ.get("GITHUB_TOKEN") if is_gh else (os.environ.get("GITCODE_TOKEN") or os.environ.get("ATOMGIT_TOKEN"))
    host = (GitHub if is_gh else GitCode)(a.repo, token)
    n = archive(host, out, dry_run=a.dry_run)
    print(f"新收 {n} 条" + ("（dry-run，未写文件）" if a.dry_run else ""))


if __name__ == "__main__":
    main()
