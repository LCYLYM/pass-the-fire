#!/usr/bin/env python3
"""传火技能的脚本。只用 Python 标准库；所有会往外发东西的动作都只打印，不自己发。

  relay.py env                         看看有没有 git / gh / 网络
  relay.py find 猫猫记账本 R-001        在登记处找到那一棒：仓库、提交、信
  relay.py find <星图链接>              链接里带 ?seed=…&me=… 也行
  relay.py init --base R-001 --seed cat-ledger --title "这一棒做了什么" [--by 昵称] [--kind remix] [--graft R-004]
                [--wish-by 许愿人] [--fills 填的是哪个空位] [--follows 遵循的规范或模板]
  relay.py init --seed cat-ledger --name 猫猫记账本 --title "…" --quote "发起人的一句原话"   （放火种：不写 --base）
                                       在当前项目写 .relay/relay.json 和一封空信 .relay/letter.md
  relay.py check                       登记前的检查（信的格式、许可证、密钥、提交是否已推送、仓库是否公开）
  relay.py comment                     生成登记评论全文（/relay + JSON），打印出来给用户看
  relay.py seed-issue                  放火种：生成登记处 issue 的正文
  relay.py number <评论链接或 id>       登记以后：算出自己拿到的编号，写回 .relay/relay.json
  relay.py card                        星图、封面、视频的链接

登记处（hub）在 references/hub.json。项目里的记录都在 .relay/ 下：
  .relay/relay.json   这一棒是谁、接的谁、代码在哪、遵循什么许可（机器读）
  .relay/letter.md    信（人读，也是下一棒拿到的东西）
"""

import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
HUB = json.loads((HERE.parent / "references" / "hub.json").read_text(encoding="utf-8"))
REL = Path(".relay")
NODE_ID = re.compile(r"^R-\d{3,}$")
BLOCK = re.compile(r"^\s*/(seed|relay)\s*```(?:json)?\s*(.*?)```", re.S)
SECTIONS = ["我走到这里了", "这个坑别踩", "剩下的，交给你"]
SECRET = re.compile(r"(AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|AIza[0-9A-Za-z_-]{35})")


def out(obj):
    print(json.dumps(obj, ensure_ascii=False, indent=1))


def die(msg):
    print(msg, file=sys.stderr)
    sys.exit(1)


def sh(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=30).stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return ""


def get(url, raw=False):
    req = urllib.request.Request(url, headers={"User-Agent": "pass-the-fire-skill", "Accept": "application/vnd.github+json"})
    tok = os.environ.get("GITHUB_TOKEN")
    if tok and "api.github.com" in url:
        req.add_header("Authorization", f"Bearer {tok}")
    with urllib.request.urlopen(req, timeout=20) as r:
        data = r.read().decode("utf-8")
    return data if raw else json.loads(data)


def need_hub():
    if not HUB.get("repo"):
        die("references/hub.json 里还没填登记处仓库。直接给我星图链接或者火种的 issue 链接也能接。")


def registry_url(path):
    return f"https://raw.githubusercontent.com/{HUB['repo']}/{HUB.get('branch', 'main')}/registry/{path}"


# ---------------------------------------------------------------- 读链：存档 + 存档之后的新评论（和星图网页同一套编号规则）
def parse(body):
    m = BLOCK.match(body or "")
    if not m:
        return None
    try:
        p = json.loads(m.group(2))
    except json.JSONDecodeError:
        return None
    return p if isinstance(p, dict) and isinstance(p.get("title"), str) and p["title"].strip() else None


def comments(repo, number):
    out_, page = [], 1
    while page <= 30:
        batch = get(f"https://api.github.com/repos/{repo}/issues/{number}/comments?per_page=100&page={page}")
        out_ += batch
        if len(batch) < 100:
            break
        page += 1
    return out_


def chain(slug):
    """返回 (存档, 全部棒)。全部棒 = 存档里的 + 最后一个 issue 上存档之后的新评论。"""
    c = get(registry_url(f"seeds/{urllib.parse.quote(slug)}.json"))
    nodes = list(c["nodes"])
    last = c["issues"][-1] if c.get("issues") else None
    if last and last.get("host") == "github":
        try:
            ids = {n["id"] for n in nodes}
            for cm in comments(last["repo"], last["number"]):
                if cm["id"] <= last.get("last_comment", 0):
                    continue
                p = parse(cm.get("body"))
                if not p or p.get("base") not in ids:
                    continue
                nid = f"R-{len(nodes) + 1:03d}"
                nodes.append({**p, "id": nid, "login": (cm.get("user") or {}).get("login"), "live": True, "comment": cm["id"]})
                ids.add(nid)
        except (urllib.error.URLError, KeyError):
            pass
    return c, nodes


def issue_chain(repo, number):
    """没有登记处存档时：直接读火种 issue，正文是 R-001，评论按顺序往下编。"""
    info = get(f"https://api.github.com/repos/{repo}/issues/{number}")
    nodes, ids = [], set()
    for cm in [{"id": 0, "body": info.get("body"), "user": info.get("user")}] + comments(repo, number):
        p = parse(cm.get("body"))
        if not p or (nodes and p.get("base") not in ids):
            continue
        nid = f"R-{len(nodes) + 1:03d}"
        nodes.append({**p, "id": nid, "kind": "seed" if not nodes else p.get("kind", "continue"), "login": (cm.get("user") or {}).get("login"), "comment": cm["id"]})
        ids.add(nid)
    title = (BLOCK.match(info.get("body") or "") and (parse(info["body"]) or {}).get("name")) or info["title"]
    return {"title": title, "issues": [{"host": "github", "repo": repo, "number": number}]}, nodes


def resolve_slug(name):
    idx = get(registry_url("index.json"))
    for s in idx.get("seeds", []):
        if name in (s["slug"], s["title"]):
            return s["slug"]
    hits = [s for s in idx.get("seeds", []) if name in s["title"]]
    if len(hits) == 1:
        return hits[0]["slug"]
    die(f"登记处里没有叫「{name}」的火种。" + (f"像的有：{'、'.join(h['title'] for h in hits)}" if hits else "让对方给你星图链接也行。"))


def cmd_find(args):
    if not args:
        die("用法：relay.py find 火种名 R-001  或  relay.py find <星图链接>")
    slug = None
    im = re.match(r"https://github\.com/([^/]+/[^/]+)/issues/(\d+)", args[0])
    if im:
        c, nodes = issue_chain(im.group(1), int(im.group(2)))
        nid = args[1] if len(args) > 1 else None
    elif args[0].startswith("http"):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(args[0]).query)
        slug, nid = (q.get("seed") or [None])[0], (q.get("me") or [None])[0]
        if not slug:
            die("链接里没有 seed=，没法找。")
    else:
        need_hub()
        slug, nid = resolve_slug(args[0]), (args[1] if len(args) > 1 else "R-001")
    if slug:
        c, nodes = chain(slug)
    if not nodes:
        die("这里还没有人放火种。")
    nid = nid or nodes[-1]["id"]
    node = next((n for n in nodes if n["id"] == nid), None)
    if not node:
        die(f"{c['title']} 里还没有 {nid}，现在一共 {len(nodes)} 棒。")
    path, n = [], node
    while n:
        path.insert(0, n)
        n = next((x for x in nodes if x["id"] == n.get("base")), None)
    taken = {x.get("fills") for x in nodes}
    out({"seed": slug, "title": c["title"], "node": node, "path": [f"{p['id']} {p.get('by') or p.get('login')}：{p['title']}" for p in path],
         "open_wishes": [w for x in nodes for w in x.get("wishes", []) if w not in taken],
         "issue": c["issues"][-1], "star_map": star_url(slug, nid) if slug else None})


def star_url(slug, nid=None):
    site = HUB.get("site") or (f"https://{HUB['repo'].split('/')[0]}.github.io/{HUB['repo'].split('/')[1]}/" if HUB.get("repo") else "")
    return site + "?" + urllib.parse.urlencode({"seed": slug, **({"me": nid} if nid else {})}) if site else None


# ---------------------------------------------------------------- 项目里的记录
def git_info():
    url = sh("git", "remote", "get-url", "origin")
    m = re.match(r"(?:git@|https://)([^/:]+)[/:]([^/]+/[^/]+?)(?:\.git)?$", url)
    return {"repo_url": f"https://{m.group(1)}/{m.group(2)}" if m else None, "commit": sh("git", "rev-parse", "--short=7", "HEAD") or None,
            "branch": sh("git", "rev-parse", "--abbrev-ref", "HEAD") or None}


def license_name():
    for f in ("LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING"):
        if Path(f).exists():
            head = Path(f).read_text(encoding="utf-8", errors="ignore")[:400]
            for name in ("MIT", "Apache", "GPL", "BSD", "MPL", "Unlicense", "CC0"):
                if name.lower() in head.lower():
                    return name
            return f
    return None


def cmd_init(args):
    opt = lambda k, d=None: args[args.index(k) + 1] if k in args else d
    REL.mkdir(exist_ok=True)
    rec = json.loads((REL / "relay.json").read_text(encoding="utf-8")) if (REL / "relay.json").exists() else {}
    base = opt("--base")
    if base and not NODE_ID.match(base):
        die("--base 要写成 R-001 这样")
    rec.update({k: v for k, v in {
        "version": 1, "hub": HUB.get("repo") or None, "seed": opt("--seed", rec.get("seed")), "base": base or rec.get("base"),
        "kind": "seed" if not base else opt("--kind", rec.get("kind") or "continue"),
        "follows": opt("--follows", rec.get("follows")), "license": license_name(), "source": git_info(),
        **{k: opt("--" + k.replace("_", "-"), rec.get(k)) for k in ("title", "by", "name", "quote", "wish_by", "fills")},
        "grafts": [opt("--graft")] if opt("--graft") else rec.get("grafts"),
    }.items() if v is not None})
    rec.setdefault("id", None)
    (REL / "relay.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if not (REL / "letter.md").exists():
        (REL / "letter.md").write_text("\n\n".join(f"## {s}\n" for s in SECTIONS) + "\n", encoding="utf-8")
    out(rec)


def read_letter():
    f = REL / "letter.md"
    if not f.exists():
        return None, ["没有 .relay/letter.md，先写信"]
    text, parts, cur, problems = f.read_text(encoding="utf-8"), {}, None, []
    for line in text.splitlines():
        h = re.match(r"^##\s+(.+?)\s*$", line)
        if h:
            cur = h.group(1)
            parts[cur] = []
        elif cur and line.strip():
            parts[cur].append(line.strip().lstrip("-").strip())
    for s in SECTIONS:
        if s not in parts:
            problems.append(f"信里缺「{s}」这一段")
        elif len(parts[s]) > 3:
            problems.append(f"「{s}」超过三句了")
    return parts, problems


def cmd_check(_):
    res = []
    add = lambda ok, what: res.append({"ok": ok, "what": what})
    parts, probs = read_letter()
    add(not probs, "信的三段格式" + ("" if not probs else "：" + "；".join(probs)))
    lic = license_name()
    add(bool(lic), f"许可证：{lic}" if lic else "没有许可证（建议补一个 MIT，问过用户再加）")
    files = sh("git", "ls-files").splitlines()
    leaked = []
    for f in files:
        p = Path(f)
        if not p.is_file() or p.stat().st_size > 1_000_000:
            continue
        try:
            if SECRET.search(p.read_text(encoding="utf-8")):
                leaked.append(f)
        except (UnicodeDecodeError, OSError):
            continue
    add(not leaked, "没有发现密钥" if not leaked else "这些文件里像是有密钥：" + "、".join(leaked[:5]))
    env_tracked = [f for f in files if re.search(r"(^|/)\.env(\.|$)", f) and not f.endswith(".example")]
    add(not env_tracked, ".env 没有进仓库" if not env_tracked else "这些 .env 进了仓库：" + "、".join(env_tracked))
    g = git_info()
    add(bool(g["repo_url"]), f"远端仓库：{g['repo_url']}" if g["repo_url"] else "还没有远端仓库（问过用户再建）")
    dirty = sh("git", "status", "--porcelain")
    add(not dirty, "改动都提交了" if not dirty else "还有没提交的改动")
    m = re.match(r"https://github\.com/([^/]+/[^/]+)$", g["repo_url"] or "")
    if m and g["commit"]:
        try:
            info = get(f"https://api.github.com/repos/{m.group(1)}")
            add(not info.get("private"), "仓库是公开的" if not info.get("private") else "仓库是私有的，别人接不了")
            try:
                get(f"https://api.github.com/repos/{m.group(1)}/commits/{g['commit']}")
                add(True, f"提交 {g['commit']} 已经推上去了")
            except urllib.error.HTTPError:
                add(False, f"提交 {g['commit']} 还没推上去")
        except urllib.error.HTTPError:
            add(False, "读不到这个仓库：没公开，或者地址不对")
        except urllib.error.URLError:
            add(False, "没网，仓库是否公开、提交是否推送没核对")
    elif g["repo_url"]:
        add(False, "不是 GitHub 仓库，是否公开、提交是否推送没核对（请用户自己看一眼）")
    out({"pass": all(r["ok"] for r in res), "checks": res})


def payload():
    rec = json.loads((REL / "relay.json").read_text(encoding="utf-8")) if (REL / "relay.json").exists() else die("先跑 relay.py init")
    parts, probs = read_letter()
    if probs:
        die("；".join(probs))
    title = rec.get("title") or die(".relay/relay.json 里缺 title：这一棒做了什么，一句话")
    p = {"version": 1, "kind": rec["kind"] if rec["kind"] in ("continue", "remix") else None, "base": rec.get("base"), "title": title[:40],
         "by": rec.get("by"), "source": {k: v for k, v in rec.get("source", {}).items() if k in ("repo_url", "commit") and v},
         "letter": {"at": " ".join(parts[SECTIONS[0]]) or None, "pit": " ".join(parts[SECTIONS[1]]) or None, "next": "；".join(parts[SECTIONS[2]]) or None},
         "wishes": [w[:16] for w in parts[SECTIONS[2]]][:3], "wish_by": rec.get("wish_by"), "fills": rec.get("fills"), "grafts": rec.get("grafts")}
    p["letter"] = {k: v[:200] for k, v in p["letter"].items() if v}
    return rec, {k: v for k, v in p.items() if v not in (None, [], {})}


def cmd_comment(_):
    rec, p = payload()
    if rec["kind"] == "seed":
        die("这是火种，用 relay.py seed-issue")
    print("/relay\n```json\n" + json.dumps(p, ensure_ascii=False, indent=1) + "\n```")


def cmd_seed_issue(_):
    rec, p = payload()
    p.pop("base", None)
    p.pop("kind", None)
    p.update({k: v for k, v in {"slug": rec.get("seed"), "name": rec.get("name"), "quote": rec.get("quote")}.items() if v})
    print("/seed\n```json\n" + json.dumps(p, ensure_ascii=False, indent=1) + "\n```")


def cmd_number(args):
    if not args:
        die("用法：relay.py number <登记评论的链接或 id>")
    cid = int(re.search(r"(\d+)\D*$", args[0]).group(1))
    rec = json.loads((REL / "relay.json").read_text(encoding="utf-8"))
    need_hub()
    _, nodes = chain(rec["seed"] or die(".relay/relay.json 里没有 seed"))
    hit = next((n for n in nodes if n.get("comment") == cid or str(n.get("ref", "")).endswith(f"/{cid}")), None)
    if not hit:
        die("没在链上找到这条评论：base 写错了，或者 JSON 坏了。打开评论看一眼。")
    rec["id"] = hit["id"]
    (REL / "relay.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    out({"id": hit["id"], "star_map": star_url(rec["seed"], hit["id"])})


def cmd_card(_):
    rec = json.loads((REL / "relay.json").read_text(encoding="utf-8")) if (REL / "relay.json").exists() else {}
    url = star_url(rec.get("seed"), rec.get("id")) if rec.get("seed") else None
    out({"star_map": url, "styles": {k: url and url + f"&style={k}" for k in ("lamp", "industrial", "silhouette")},
         "how": "打开链接：「存图」得到封面，「录视频」得到带配乐的视频；要逐帧精确的视频，用登记处仓库里的 tools/video/render.mjs"})


def cmd_env(_):
    online = True
    try:
        urllib.request.urlopen("https://api.github.com", timeout=6)
    except Exception:
        online = False
    gh = False
    if shutil.which("gh"):
        r = subprocess.run(["gh", "auth", "status"], capture_output=True, text=True)
        gh = r.returncode == 0
    out({"git": bool(shutil.which("git")), "gh_logged_in": gh, "online": online, "in_repo": sh("git", "rev-parse", "--is-inside-work-tree") == "true", "hub": HUB.get("repo") or None})


CMDS = {"env": cmd_env, "find": cmd_find, "init": cmd_init, "check": cmd_check, "comment": cmd_comment, "seed-issue": cmd_seed_issue, "number": cmd_number, "card": cmd_card}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in CMDS:
        print(__doc__)
        sys.exit(0 if len(sys.argv) < 2 else 1)
    CMDS[sys.argv[1]](sys.argv[2:])
