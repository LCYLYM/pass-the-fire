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
import shutil
import sys
import tempfile
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BLOCK = re.compile(r"^\s*/(seed|relay)\s*```(?:json)?\s*(.*?)```", re.S)
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
NODE_ID = re.compile(r"^R-\d{3,}$")
HASH = re.compile(r"^[0-9a-f]{64}$")
MAX_BODY = 20000
TEXT_LIMITS = {"title": 40, "by": 20, "wish_by": 20, "fills": 16, "quote": 40}


def now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def canonical(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def chain_hash(prev, record):
    body = {k: v for k, v in record.items() if k != "hash"}
    return hashlib.sha256(((prev or "") + canonical(body)).encode("utf-8")).hexdigest()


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
    """GitCode 开放接口（v5，和 Gitee 同形）。未在真实仓库上跑过，字段名以官方文档为准。"""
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
        "source": {k: s(src.get(k), 200) for k in ("repo_url", "commit", "path") if s(src.get(k), 200)} or None,
        "letter": {k: s(letter.get(k), 200) for k in ("at", "pit", "next") if s(letter.get(k), 200)} or None,
        "wishes": [w.strip()[:16] for w in p.get("wishes", []) if isinstance(w, str) and w.strip()][:3] if isinstance(p.get("wishes"), list) else [],
        "wish_by": s(p.get("wish_by"), TEXT_LIMITS["wish_by"]),
        "fills": s(p.get("fills"), TEXT_LIMITS["fills"]),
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


def archive(host, out_dir, log=print):
    seeds_dir = out_dir / "seeds"
    chains = {}
    for f in sorted(seeds_dir.glob("*.json")) if seeds_dir.exists() else []:
        c = load(f)
        bad = verify(c)
        if bad:
            raise SystemExit(f"{f} 的哈希链在 {bad} 处对不上，先查清楚再跑")
        chains[c["slug"]] = c
    seen = {n["ref"] for c in chains.values() for n in c["nodes"]}
    by_issue = {(i["host"], i["repo"], i["number"]): c for c in chains.values() for i in c["issues"]}
    start_heads = {slug: c.get("head") for slug, c in chains.items()}
    added = 0

    for issue in host.issues():
        key = (host.name, host.repo, issue["number"])
        chain = by_issue.get(key)
        if chain is None:  # 新 issue：是不是火种，或者是不是接着记的记录者
            kind, p = parse(issue["body"])
            if kind != "seed" or p is None:
                continue
            cont = p.get("continues") if isinstance(p.get("continues"), dict) else None
            if cont:
                head = cont.get("head")
                target = next((c for c in chains.values() if isinstance(head, str) and HASH.match(head) and head in {c.get("head"), start_heads.get(c["slug"])}), None)
                if not target:
                    log(f"#{issue['number']} 要接的链找不到（head 对不上），跳过")
                    continue
                chain = target
                chain["issues"].append({"host": host.name, "repo": host.repo, "number": issue["number"], "role": "recorder",
                                        "recorder": issue["login"], "continues": cont.get("head"), "last_comment": 0})
                log(f"#{issue['number']} 由 {issue['login']} 接着记 {chain['slug']}")
            else:
                slug = p.get("slug") if isinstance(p.get("slug"), str) and SLUG.match(p.get("slug")) else f"seed-{issue['number']}"
                if slug in chains:
                    slug = f"{slug}-{issue['number']}"
                rec = clean(p, issue["login"])
                if not rec:
                    log(f"#{issue['number']} 的 /seed 缺 title，跳过")
                    continue
                chain = {"slug": slug, "title": s(p.get("name"), 16) or s(issue["title"], 16) or rec["title"][:16],
                         "quote": s(p.get("quote"), 40), "issues": [{"host": host.name, "repo": host.repo, "number": issue["number"], "role": "seed", "last_comment": 0}],
                         "nodes": [], "head": None}
                ref = f"{host.name}:{host.repo}#{issue['number']}"
                if ref not in seen:
                    append(chain, rec, ref, issue["created_at"])
                    seen.add(ref)
                    added += 1
                chains[slug] = chain
                log(f"#{issue['number']} 新火种 {slug}")
            by_issue[key] = chain
        entry = next(i for i in chain["issues"] if (i["host"], i["repo"], i["number"]) == key)
        entry["state"] = issue["state"]
        for c in host.comments(issue["number"]):
            entry["last_comment"] = max(entry.get("last_comment", 0), c["id"])
            ref = f"{host.name}:{host.repo}#{issue['number']}/{c['id']}"
            if ref in seen:
                continue
            kind, p = parse(c["body"])
            if kind != "relay" or p is None:
                continue
            rec = clean(p, c["login"])
            if rec and append(chain, rec, ref, c["created_at"]):
                seen.add(ref)
                added += 1

    seeds_dir.mkdir(parents=True, exist_ok=True)
    index = []
    for c in sorted(chains.values(), key=lambda c: c["nodes"][0]["at"] if c["nodes"] else ""):
        c["archived_at"] = now() if added else c.get("archived_at", now())
        (seeds_dir / f"{c['slug']}.json").write_text(json.dumps(c, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        index.append({"slug": c["slug"], "title": c["title"], "count": len(c["nodes"]), "head": c["head"],
                      "open": [i["number"] for i in c["issues"] if i.get("state") == "open"]})
    (out_dir / "index.json").write_text(json.dumps({"seeds": index}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return added


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--repo", required=True, help="登记处仓库 owner/name")
    ap.add_argument("--host", choices=["github", "gitcode"], default="github")
    ap.add_argument("--out", default=str(ROOT / "registry"))
    ap.add_argument("--verify", action="store_true", help="只复算现有存档的哈希链")
    ap.add_argument("--dry-run", action="store_true", help="只打印和校验，不写 registry")
    a = ap.parse_args()
    out = Path(a.out)
    if a.verify:
        bad = [(f.name, verify(load(f))) for f in sorted((out / "seeds").glob("*.json"))]
        for name, b in bad:
            print(f"{name}: {'对得上' if not b else '在 ' + b + ' 处断了'}")
        sys.exit(1 if any(b for _, b in bad) else 0)
    token = os.environ.get("GITHUB_TOKEN" if a.host == "github" else "GITCODE_TOKEN")
    host = (GitHub if a.host == "github" else GitCode)(a.repo, token)
    if a.dry_run:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td) / "registry"
            if out.exists():
                shutil.copytree(out, tmp)
            else:
                tmp.mkdir(parents=True)
            n = archive(host, tmp)
        print(f"新收 {n} 条（dry-run，未写入）")
        return
    n = archive(host, out)
    print(f"新收 {n} 条")


if __name__ == "__main__":
    main()
