#!/usr/bin/env python3
"""传火技能的脚本。只用 Python 标准库；所有会往外发东西的动作都只打印，不自己发。

  relay.py hello [--offline]           第一次见面：宣传图、现在有哪些火种在传、当前目录的状态
  relay.py env                         看看有没有 git / gh / 网络
  relay.py find 猫猫记账本 R-001        在登记处找到那一棒：仓库、提交、信
  relay.py find <星图或 issue 链接>     支持 ?seed=、?repo=&issue=、评论链接与未归档火种
  relay.py init --base R-001 --seed cat-ledger [--issue 1] --title "这一棒做了什么"
                [--by 昵称] [--kind remix] [--graft R-004] [--wish-by 许愿人] [--fills 空位] [--follows 规范]
  relay.py init --seed cat-ledger --name 猫猫记账本 --title "…" --quote "发起人的一句原话"   （放火种：不写 --base）
                                       在当前项目写 .relay/relay.json 和空白信模板 .relay/letter.md
  relay.py check                       登记前的检查（信的内容、许可证、密钥、工作区干净、.relay 已提交且推送）
  relay.py comment                     生成登记评论全文（/relay + JSON，动态绑定当前已提交 HEAD）
  relay.py seed-issue                  放火种：生成登记处 issue 正文（动态绑定当前已提交 HEAD）
  relay.py number <评论或 issue 链接>   登记以后：算出编号与稳定身份 ref，写回 .relay/relay.json（兼容首次存档前）
  relay.py card                        星图、封面、视频的稳定分享链接

登记处（hub）在 references/hub.json。项目里的记录都在 .relay/ 下：
  .relay/relay.json   这一棒是谁、接的谁、遵循什么许可、登记后的稳定身份（机器读）
  .relay/letter.md    信（人读，也是下一棒拿到的东西）
"""

import argparse
import http.client
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
HUB_FILE = Path(os.environ.get("PTF_HUB_FILE") or (HERE.parent / "references" / "hub.json"))
# 只记一件事：这台电脑上的用户见过开场介绍没有。写不进去就当每次都是第一次，不报错
STATE_DIR = Path(os.environ.get("PTF_STATE_DIR") or (Path.home() / ".pass-the-fire"))
HUB = json.loads(HUB_FILE.read_text(encoding="utf-8"))
GITHUB_API = os.environ.get("PTF_GITHUB_API", "https://api.github.com").rstrip("/")
GITCODE_API = os.environ.get("PTF_GITCODE_API", "https://api.gitcode.com/api/v5").rstrip("/")
ATOMGIT_API = os.environ.get("PTF_ATOMGIT_API", "https://api.atomgit.com/api/v5").rstrip("/")
RAW_BASE = os.environ.get("PTF_RAW_BASE", "https://raw.githubusercontent.com").rstrip("/")
GITCODE_RAW_BASE = os.environ.get("PTF_GITCODE_RAW_BASE", "https://raw.gitcode.com").rstrip("/")
ATOMGIT_RAW_BASE = os.environ.get("PTF_ATOMGIT_RAW_BASE", "https://raw.atomgit.com").rstrip("/")
HTTP_TIMEOUT = float(os.environ.get("PTF_HTTP_TIMEOUT", "20"))
REGISTRY_TIMEOUT = float(os.environ.get("PTF_REGISTRY_TIMEOUT", "5"))
NET_ERR = (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException)
_UNREACHABLE_HOSTS = set()

REL = Path(".relay")
MAX_BODY = 20000
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
NODE_ID = re.compile(r"^R-\d{3,}$")
HASH = re.compile(r"^[0-9a-f]{64}$")
COMMIT_RE = re.compile(r"^[0-9a-fA-F]{7,40}$")
REPO_SLUG_RE = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")
HOST_LABEL_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$")
URL_SEG_RE = re.compile(r"^[A-Za-z0-9._][A-Za-z0-9._-]*$")
IPV4_RE = re.compile(r"^\d+(?:\.\d+){3}$")
FORBIDDEN_URL_RE = re.compile(r"[\x00-\x1f\x7f\s@?#\\;|&$`'\"<>]")
FORBIDDEN_PATH_RE = re.compile(r"[\x00-\x1f\x7f\\;|&$`'\"<>?*]")
REF_RE = re.compile(r"^([a-z0-9-]+):([A-Za-z0-9._-]+/[A-Za-z0-9._-]+)#(\d+)(?:/(\d+))?$")
BLOCK = re.compile(r"^\s*/(seed|relay)\s*```(?:json)?\s*(.*?)```", re.S)
SECTIONS = ["我走到这里了", "这个坑别踩", "剩下的，交给你"]
REQUIRED_SECTIONS = [SECTIONS[0], SECTIONS[2]]
PLACEHOLDER_LINE = re.compile(r"^(?:[.\-_*•…\s]+|todo)$", re.I)
SECRET = re.compile(
    r"(AKIA[0-9A-Z]{16}"
    r"|LTAI[0-9A-Za-z]{12,}"
    r"|AKID[0-9A-Za-z]{32}"
    r"|gh[pousr]_[A-Za-z0-9]{30,}"
    r"|github_pat_[A-Za-z0-9_]{40,}"
    r"|glpat-[A-Za-z0-9_-]{20,}"
    r"|hf_[A-Za-z0-9]{20,}"
    r"|sk-[A-Za-z0-9_-]{20,}"
    r"|xox[baprs]-[A-Za-z0-9-]{10,}"
    r"|-----BEGIN [A-Z ]*PRIVATE KEY-----"
    r"|AIza[0-9A-Za-z_-]{35}"
    r"|https?://[^/\s:@\"']+:[^/\s:@\"']{8,}@(?:github|gitcode|atomgit|gitlab|gitee)\.com)"
)
SENSITIVE_FILE_RE = re.compile(
    r"(?:^|/)(?:"
    r"\.env(?:\.[^/]+)?"
    r"|id_(?:rsa|dsa|ecdsa|ed25519)"
    r"|\.(?:netrc|npmrc|pypirc|git-credentials)"
    r"|\.aws/credentials"
    r"|(?:token|auth|credentials|service[-_]?account)\.json"
    r"|cookies\.txt"
    r"|[^/]+\.(?:pem|key|p12|pfx|kdbx)"
    r")$",
    re.I,
)
SAFE_EXAMPLE_RE = re.compile(r"\.(?:example|sample|template|dist|pub)$", re.I)
LOCAL_HOME_PATH_RE = re.compile(
    r"(?:^|[\s'\"(\[（：:])(?:/[Uu]sers/[A-Za-z0-9._-]+/|/home/[A-Za-z0-9._-]+/|[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\)"
)
CN_PHONE_RE = re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")
CN_ID_RE = re.compile(r"(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def out(obj):
    print(json.dumps(obj, ensure_ascii=False, indent=1))


def die(msg):
    print(msg, file=sys.stderr)
    sys.exit(1)


def run_git(*args):
    try:
        return subprocess.run(["git", *args], capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.TimeoutExpired):
        return None


def sh(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=30).stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return ""


def normalize_host(h):
    return "gitcode" if h in ("gitcode", "atomgit") else "github"


def url_host(repo_url):
    if not isinstance(repo_url, str):
        return None
    if re.match(r"^https://(?:gitcode|atomgit)\.com/", repo_url):
        return "gitcode"
    if re.match(r"^https://github\.com/", repo_url):
        return "github"
    return None


def infer_init_host(explicit_host, repo_arg, prev_host, remote_url):
    if explicit_host:
        return normalize_host(explicit_host)
    if repo_arg:
        if repo_arg == hub_repo_for("gitcode"):
            return "gitcode"
        if repo_arg == hub_repo_for("github"):
            return "github"
    if prev_host:
        return normalize_host(prev_host)
    rh = url_host(remote_url)
    if rh:
        return rh
    return default_hub_host()


def configured_hubs():
    hubs = {}
    if isinstance(HUB.get("hubs"), dict):
        for k, v in HUB["hubs"].items():
            if k in ("github", "gitcode") and isinstance(v, dict) and v.get("repo"):
                hubs[k] = v["repo"]
    if HUB.get("repo"):
        hubs.setdefault(normalize_host(HUB.get("host")), HUB["repo"])
    return hubs


def hub_repo_for(host="github"):
    h = normalize_host(host)
    hubs = configured_hubs()
    return hubs.get(h) or (HUB.get("repo") if h == normalize_host(HUB.get("host")) else None)


def default_hub_host():
    dh = HUB.get("default_host")
    if dh in ("github", "gitcode") and hub_repo_for(dh):
        return dh
    return normalize_host(HUB.get("host"))


def get(url, raw=False, timeout=None):
    is_gc = url.startswith(GITCODE_API) or url.startswith(ATOMGIT_API) or "api.gitcode.com" in url or "api.atomgit.com" in url
    is_gh_api = not is_gc and (url.startswith(GITHUB_API) or "api.github.com" in url)
    headers = {"User-Agent": "pass-the-fire-skill"}
    if is_gh_api:
        headers["Accept"] = "application/vnd.github+json"
    if is_gc:
        gtok = os.environ.get("GITCODE_TOKEN") or os.environ.get("ATOMGIT_TOKEN") or os.environ.get("AG_TOKEN")
        if gtok and "access_token=" not in url:
            url += ("&" if "?" in url else "?") + "access_token=" + urllib.parse.quote(gtok)
    req = urllib.request.Request(url, headers=headers)
    tok = os.environ.get("GITHUB_TOKEN")
    if tok and is_gh_api:
        req.add_header("Authorization", f"Bearer {tok}")
    with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT if timeout is None else timeout) as r:
        data = r.read().decode("utf-8")
    return data if raw else json.loads(data)


def need_hub(hub_repo=None):
    repo = hub_repo or HUB.get("repo") or next(iter(configured_hubs().values()), None)
    if not repo:
        die("references/hub.json 里还没填登记处仓库。直接给我星图链接或者火种的 issue 链接也能接。")
    return repo


def registry_url(path, hub_repo=None, branch=None, host="github"):
    h = host if host in ("github", "gitcode", "atomgit") else normalize_host(host)
    br = branch or HUB.get("branch", "main")
    if h == "gitcode":
        repo = hub_repo or hub_repo_for("gitcode")
        return f"{GITCODE_RAW_BASE}/{repo}/raw/{br}/registry/{path}"
    if h == "atomgit":
        repo = hub_repo or hub_repo_for("gitcode")
        return f"{ATOMGIT_RAW_BASE}/{repo}/raw/{br}/registry/{path}"
    repo = hub_repo or hub_repo_for("github") or HUB.get("repo")
    return f"{RAW_BASE}/{repo}/{br}/registry/{path}"


def registry_sources(preferred_host=None, hub_repo=None):
    """按目标平台决定存档源顺序：GitCode/AtomGit 优先直走 raw.gitcode.com，不碰 GitHub raw。"""
    gc_cfg = hub_repo_for("gitcode")
    gh_cfg = hub_repo_for("github") or HUB.get("repo")
    gc_repo = hub_repo if (preferred_host in ("gitcode", "atomgit") and hub_repo and hub_repo != gh_cfg) else gc_cfg
    gh_repo = hub_repo if (preferred_host in (None, "github") and hub_repo and hub_repo != gc_cfg) else gh_cfg
    sources = []

    def add_src(h, r):
        if r and (h, r) not in sources:
            sources.append((h, r))

    if preferred_host in ("gitcode", "atomgit"):
        if gc_repo:
            add_src("gitcode", gc_repo)
            add_src("atomgit", gc_repo)
        elif gh_repo:
            add_src("github", gh_repo)
    elif preferred_host == "github":
        add_src("github", gh_repo)
        if gc_repo:
            add_src("gitcode", gc_repo)
            add_src("atomgit", gc_repo)
    else:
        first = default_hub_host()
        if first == "gitcode" and gc_repo:
            add_src("gitcode", gc_repo)
            add_src("atomgit", gc_repo)
            add_src("github", gh_repo)
        else:
            add_src("github", gh_repo)
            if gc_repo:
                add_src("gitcode", gc_repo)
                add_src("atomgit", gc_repo)
    return sources


def fetch_registry_json(path, hub_repo=None, branch=None, host=None):
    sources = registry_sources(preferred_host=host, hub_repo=hub_repo)
    if not sources:
        return None, "no_hub"
    saw_unreachable = False
    for raw_host, repo in sources:
        if raw_host in _UNREACHABLE_HOSTS:
            saw_unreachable = True
            continue
        try:
            data = get(registry_url(path, hub_repo=repo, branch=branch, host=raw_host), timeout=REGISTRY_TIMEOUT)
            if isinstance(data, dict):
                return data, "ok"
            _UNREACHABLE_HOSTS.add(raw_host)
            saw_unreachable = True
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None, "missing"
            saw_unreachable = True
        except (*NET_ERR, json.JSONDecodeError):
            _UNREACHABLE_HOSTS.add(raw_host)
            saw_unreachable = True
    return None, "unreachable" if saw_unreachable else "missing"


# ---------------------------------------------------------------- 统一协议：解析、来源校验、跨 issue 排序与编号
def clean_str(v, n):
    return v.strip()[:n] if isinstance(v, str) and v.strip() else None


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
    for seg in t.split("/"):
        if not seg or seg in (".", "..") or seg.startswith("-"):
            return None
    return t


def clean_source(src):
    if not isinstance(src, dict):
        return None
    repo_url = normalize_repo_url(src.get("repo_url"))
    if not repo_url:
        return None
    res = {"repo_url": repo_url}
    commit = clean_commit(src.get("commit"))
    if commit:
        res["commit"] = commit
    sub = clean_subpath(src.get("path"))
    if sub:
        res["path"] = sub
    return res


def validate_source_for_handoff(node):
    src = node.get("source")
    warnings = []
    if not isinstance(src, dict):
        return False, ["缺少有效的代码来源（source.repo_url 缺失或不合法）"]
    repo_url = normalize_repo_url(src.get("repo_url"))
    if not repo_url:
        warnings.append("仓库地址不是合法的 https:// 仓库链接")
    commit = clean_commit(src.get("commit"))
    if not commit:
        warnings.append("缺少有效的固定提交号（必须是 7–40 位十六进制 commit）")
    if "path" in src and not clean_subpath(src.get("path")):
        warnings.append("子目录 path 不合法")
    return not warnings, warnings


def parse_ref(ref):
    if not isinstance(ref, str):
        return None
    m = REF_RE.match(ref)
    if not m:
        return None
    return {"host": m.group(1), "repo": m.group(2), "issue": int(m.group(3)), "comment": int(m.group(4)) if m.group(4) is not None else 0}


def make_ref(host, repo, issue_num, comment_id=0):
    return f"{host}:{repo}#{issue_num}/{comment_id}" if comment_id else f"{host}:{repo}#{issue_num}"


def parse_block(body, expected_kind=None):
    if not isinstance(body, str) or len(body) > MAX_BODY:
        return None, None
    m = BLOCK.match(body)
    if not m:
        return None, None
    kind = m.group(1)
    if expected_kind and kind != expected_kind:
        return kind, None
    try:
        p = json.loads(m.group(2))
    except json.JSONDecodeError:
        return kind, None
    return kind, p if isinstance(p, dict) else None


def clean_node(p, login, nid, ref=None, issue_num=None, comment_id=None, live=False, force_kind=None):
    title = clean_str(p.get("title"), 40)
    if not title:
        return None
    src = clean_source(p.get("source"))
    letter_raw = p.get("letter") if isinstance(p.get("letter"), dict) else {}
    letter = {k: clean_str(letter_raw.get(k), 200) for k in ("at", "pit", "next") if clean_str(letter_raw.get(k), 200)} or None
    parsed_ref = parse_ref(ref or p.get("ref"))
    node_ref = ref or p.get("ref")
    node_issue = issue_num if issue_num is not None else (parsed_ref["issue"] if parsed_ref else None)
    node_comment = comment_id if comment_id is not None else (parsed_ref["comment"] if parsed_ref else None)
    base = p.get("base") if isinstance(p.get("base"), str) and NODE_ID.match(p.get("base")) else None
    kind = force_kind or ("remix" if p.get("kind") == "remix" else ("seed" if p.get("kind") == "seed" else "continue"))
    rec = {
        "id": nid,
        "kind": kind,
        "base": None if kind == "seed" else base,
        "title": title,
        "by": clean_str(p.get("by"), 20) or login,
        "login": login,
        "source": src,
        "letter": letter,
        "wishes": [w.strip()[:16] for w in p.get("wishes", []) if isinstance(w, str) and w.strip()][:3] if isinstance(p.get("wishes"), list) else [],
        "wish_by": clean_str(p.get("wish_by"), 20),
        "fills": clean_str(p.get("fills"), 16),
        "form": clean_str(p.get("form"), 8),
        "grafts": [g for g in p.get("grafts", []) if isinstance(g, str) and NODE_ID.match(g)][:1] if isinstance(p.get("grafts"), list) else [],
        "ref": node_ref,
        "issue": node_issue,
        "comment": node_comment,
        "hash": p.get("hash"),
    }
    if live:
        rec["live"] = True
    return {k: v for k, v in rec.items() if v not in (None, [], {}) or k in ("comment",)}


def api_base(repo, host="github"):
    return f"{GITCODE_API}/repos/{repo}" if normalize_host(host) == "gitcode" else f"{GITHUB_API}/repos/{repo}"


def fetch_issue(repo, number, host="github"):
    h = normalize_host(host)
    try:
        return get(f"{api_base(repo, h)}/issues/{number}")
    except NET_ERR:
        if h == "gitcode" and ATOMGIT_API != GITCODE_API:
            return get(f"{ATOMGIT_API}/repos/{repo}/issues/{number}")
        raise


def fetch_comments(repo, number, host="github"):
    h = normalize_host(host)
    def _pull(base):
        out_, page = [], 1
        while page <= 30:
            batch = get(f"{base}/issues/{number}/comments?per_page=100&page={page}")
            out_ += batch
            if len(batch) < 100:
                break
            page += 1
        return out_
    try:
        return _pull(api_base(repo, h))
    except NET_ERR:
        if h == "gitcode" and ATOMGIT_API != GITCODE_API:
            return _pull(f"{ATOMGIT_API}/repos/{repo}")
        raise


def merge_live_comments(archived_nodes, issue_batches):
    nodes = [dict(n) for n in archived_nodes]
    ids = {n["id"] for n in nodes}
    seen = {n["ref"] for n in nodes if n.get("ref")}
    candidates = []
    for batch in issue_batches:
        host = batch.get("host", "github")
        repo = batch["repo"]
        issue_num = int(batch["number"])
        wm = int(batch.get("last_comment", 0))
        for cm in batch.get("comments", []):
            cid = int(cm.get("id") or 0)
            if not cid or cid <= wm:
                continue
            ref = make_ref(host, repo, issue_num, cid)
            if ref in seen:
                continue
            candidates.append((iso_ms(cm.get("created_at")), issue_num, cid, ref, cm))

    candidates.sort(key=lambda item: (item[0], item[1], item[2]))
    for _, issue_num, cid, ref, cm in candidates:
        if ref in seen:
            continue
        _, p = parse_block(cm.get("body"), expected_kind="relay")
        if not p:
            continue
        nid = f"R-{len(nodes) + 1:03d}"
        node = clean_node(
            p,
            (cm.get("user") or {}).get("login") or cm.get("login"),
            nid,
            ref=ref,
            issue_num=issue_num,
            comment_id=cid,
            live=True,
            force_kind="seed" if not nodes else ("remix" if p.get("kind") == "remix" else "continue"),
        )
        if not node:
            continue
        if nodes and node.get("base") not in ids:
            continue
        nodes.append(node)
        ids.add(nid)
        seen.add(ref)
    return nodes


def fetch_index(hub_repo=None, branch=None, host=None):
    data, status = fetch_registry_json("index.json", hub_repo=hub_repo, branch=branch, host=host)
    return data if status == "ok" else None


def find_slug_in_index(index_data, repo, issue_num, host="github"):
    if not isinstance(index_data, dict):
        return None
    for s in index_data.get("seeds", []):
        for i in s.get("issues", []):
            if normalize_host(i.get("host")) == normalize_host(host) and i.get("repo") == repo and int(i.get("number", -1)) == int(issue_num):
                return s["slug"]
    return None


def load_archived_chain(slug, hub_repo=None, branch=None, expected_repo=None, expected_issue=None, expected_host="github", host=None):
    c, status = fetch_registry_json(f"seeds/{urllib.parse.quote(slug)}.json", hub_repo=hub_repo, branch=branch, host=host)
    if status != "ok" or not isinstance(c, dict):
        return None, None, status, False
    issues = [dict(i) for i in c.get("issues", [])]
    if expected_repo and expected_issue is not None:
        want_host = normalize_host(expected_host)
        in_chain = any(normalize_host(i.get("host")) == want_host and i.get("repo") == expected_repo and int(i.get("number", -1)) == int(expected_issue) for i in issues)
        if not in_chain:
            attached = False
            try:
                info = fetch_issue(expected_repo, expected_issue, host=want_host)
                _, p = parse_block(info.get("body"), expected_kind="seed")
                cont = p.get("continues") if isinstance(p, dict) and isinstance(p.get("continues"), dict) else None
                if cont and isinstance(cont.get("head"), str) and HASH.match(cont["head"]) and c.get("head") == cont["head"] and all(i.get("state") == "closed" for i in issues):
                    issues.append({"host": want_host, "repo": expected_repo, "number": int(expected_issue), "role": "recorder", "last_comment": 0})
                    attached = True
            except (*NET_ERR, KeyError):
                pass
            if not attached:
                return None, None, "collision", False

    archived_nodes = []
    for n in c.get("nodes", []):
        node = clean_node(n, n.get("login"), n["id"], ref=n.get("ref"), force_kind=n.get("kind"))
        if node:
            archived_nodes.append(node)

    live_issues = [i for i in issues if normalize_host(i.get("host")) in ("github", "gitcode")]
    live_error = False
    nodes = archived_nodes
    if live_issues:
        try:
            # 全有或全无：任一 issue 拉取失败时不应用残缺增量
            batches = [
                {
                    "host": normalize_host(i.get("host")),
                    "repo": i["repo"],
                    "number": int(i["number"]),
                    "last_comment": int(i.get("last_comment", 0)),
                    "comments": fetch_comments(i["repo"], int(i["number"]), host=normalize_host(i.get("host"))),
                }
                for i in live_issues
            ]
            nodes = merge_live_comments(archived_nodes, batches)
        except (*NET_ERR, KeyError):
            live_error = True
    c_out = {**c, "issues": issues}
    return c_out, nodes, "ok", live_error


def issue_chain(repo, number, host="github"):
    """没有登记处存档时：直接读火种 issue，正文只认 /seed（非 continues），评论只认 /relay。"""
    eff_host = normalize_host(host)
    num = int(number)
    info = fetch_issue(repo, num, host=eff_host)
    _, p = parse_block(info.get("body"), expected_kind="seed")
    if not p or isinstance(p.get("continues"), dict):
        return {"slug": None, "title": info.get("title") or repo, "issues": [{"host": eff_host, "repo": repo, "number": num, "role": "seed", "state": info.get("state")}]}, []
    root = clean_node(
        p,
        (info.get("user") or {}).get("login"),
        "R-001",
        ref=make_ref(eff_host, repo, num, 0),
        issue_num=num,
        comment_id=0,
        live=True,
        force_kind="seed",
    )
    if not root:
        return {"slug": None, "title": info.get("title") or repo, "issues": [{"host": eff_host, "repo": repo, "number": num, "role": "seed", "state": info.get("state")}]}, []
    nodes = merge_live_comments([root], [{"host": eff_host, "repo": repo, "number": num, "last_comment": 0, "comments": fetch_comments(repo, num, host=eff_host)}])
    slug = p.get("slug") if isinstance(p.get("slug"), str) and SLUG.match(p.get("slug")) else None
    title = clean_str(p.get("name"), 16) or clean_str(info.get("title"), 16) or root["title"][:16]
    return {"slug": slug, "title": title, "issues": [{"host": eff_host, "repo": repo, "number": num, "role": "seed", "state": info.get("state")}]}, nodes


def find_unarchived_seed_issue(name, hub_repo, host="github"):
    """首次存档前：按火种名或 slug 扫描指定登记处仓库的 /seed issue 作为兜底。"""
    if not hub_repo:
        return None
    eff_host = normalize_host(host)
    bases = [api_base(hub_repo, eff_host)]
    if eff_host == "gitcode" and ATOMGIT_API != GITCODE_API:
        bases.append(f"{ATOMGIT_API}/repos/{hub_repo}")
    for base in bases:
        exact, partial = [], []
        try:
            for page in range(1, 6):
                batch = get(f"{base}/issues?state=all&sort=created&direction=asc&per_page=100&page={page}")
                for i in batch:
                    if "pull_request" in i:
                        continue
                    _, p = parse_block(i.get("body"), expected_kind="seed")
                    if not p or isinstance(p.get("continues"), dict):
                        continue
                    slug = p.get("slug") if isinstance(p.get("slug"), str) and SLUG.match(p.get("slug")) else None
                    title = clean_str(p.get("name"), 16) or clean_str(i.get("title"), 16) or ""
                    if name in (slug, title):
                        exact.append(int(i["number"]))
                    elif name and name in title:
                        partial.append((int(i["number"]), title))
                if len(batch) < 100:
                    break
        except (*NET_ERR, json.JSONDecodeError):
            continue
        if len(exact) == 1:
            return exact[0]
        if not exact and len(partial) == 1:
            return partial[0][0]
        return None
    return None


def scan_hubs_for_seed(name, preferred_host=None, preferred_repo=None):
    order = []
    if preferred_repo:
        order.append((normalize_host(preferred_host), preferred_repo))
    hubs = configured_hubs()
    first = default_hub_host()
    for h in (first, "gitcode" if first == "github" else "github"):
        r = hubs.get(h)
        if r and (h, r) not in order:
            order.append((h, r))
    for h, r in order:
        num = find_unarchived_seed_issue(name, r, host=h)
        if num is not None:
            return h, r, num
    return None, None, None


def resolve_chain(slug=None, repo=None, issue_num=None, hub_repo=None, branch=None, allow_hub_scan=False, host=None):
    """统一链解析：优先按 (host, repo, issue) 查 index.json -> 查 seeds/<slug>.json -> 回退直读 issue。"""
    reg_host = normalize_host(host) if host else ("gitcode" if repo and repo == hub_repo_for("gitcode") else None)
    eff_hub = hub_repo or hub_repo_for(reg_host or default_hub_host()) or HUB.get("repo")
    eff_host = reg_host or "github"
    eff_repo = repo or (hub_repo_for(eff_host) if eff_host == "gitcode" else (hub_repo_for("github") or eff_hub))
    # 1. 有 issue 时优先查 index.json 反向映射（处理删评与 slug 冲突改名）
    if issue_num is not None and eff_repo and eff_hub:
        idx = fetch_index(eff_hub, branch, host=reg_host)
        mapped = find_slug_in_index(idx, eff_repo, issue_num, host=eff_host)
        if mapped:
            c, nodes, status, live_err = load_archived_chain(mapped, hub_repo=eff_hub, branch=branch, host=reg_host)
            if status == "ok":
                return mapped, c, nodes, live_err

    # 2. 尝试按 slug 读存档
    if slug and eff_hub:
        c, nodes, status, live_err = load_archived_chain(
            slug, hub_repo=eff_hub, branch=branch, expected_repo=eff_repo, expected_issue=issue_num, expected_host=eff_host, host=reg_host
        )
        if status == "ok":
            return slug, c, nodes, live_err
        if status in ("missing", "collision", "unreachable") and issue_num is not None and eff_repo:
            c2, nodes2 = issue_chain(eff_repo, issue_num, host=eff_host)
            return c2.get("slug") or slug, c2, nodes2, False
        if status in ("missing", "unreachable") and allow_hub_scan:
            fh, fr, found_num = scan_hubs_for_seed(slug, preferred_host=host, preferred_repo=repo)
            if found_num is not None:
                c2, nodes2 = issue_chain(fr, found_num, host=fh)
                return c2.get("slug") or slug, c2, nodes2, False
        if status == "unreachable":
            die("连不上存档索引；如果火种在 GitCode / AtomGit，请带上完整的火种 issue 链接。")
        if status == "missing":
            die(f"登记处里还没有火种「{slug}」的存档。如果这是今天刚放的火种，请带上火种 issue 链接或 --issue 编号。")

    # 3. 直接按 host + repo + issue 读
    if issue_num is not None and eff_repo:
        c2, nodes2 = issue_chain(eff_repo, issue_num, host=eff_host)
        return c2.get("slug") or slug, c2, nodes2, False

    die("缺少火种信息：请提供火种名、星图链接或火种 issue 链接。")


def resolve_slug_or_issue(name, hub_repo=None):
    dh = default_hub_host()
    repo = hub_repo or hub_repo_for(dh) or need_hub(hub_repo)
    idx = fetch_index(repo, host=None if not hub_repo else None)
    if idx:
        seeds = idx.get("seeds", [])
        for s in seeds:
            if name in (s["slug"], s["title"]):
                return s["slug"], None, None, None
        hits = [s for s in seeds if name in s["title"]]
        if len(hits) == 1:
            return hits[0]["slug"], None, None, None
        if len(hits) > 1:
            die(f"登记处里没有叫「{name}」的火种。像的有：{'、'.join(h['title'] for h in hits)}")
    fh, fr, num = scan_hubs_for_seed(name, preferred_repo=hub_repo)
    if num is not None:
        return None, num, fh, fr
    die(f"登记处里没有叫「{name}」的火种。让对方给你星图链接或火种 issue 链接也行。")


def resolve_target_node(nodes, nid=None, ref=None, issue_num=None, comment_id=None, default_last=False):
    if ref:
        short = re.match(r"^(\d+)/(\d+)$", ref)
        if short:
            i_num, c_num = int(short.group(1)), int(short.group(2))
            return next((n for n in nodes if (n.get("issue") == i_num and n.get("comment") == c_num) or str(n.get("ref", "")).endswith(f"#{i_num}/{c_num}")), None)
        return next((n for n in nodes if n.get("ref") == ref), None)
    if comment_id is not None:
        cid = int(comment_id)
        if issue_num is not None:
            return next((n for n in nodes if (n.get("issue") == int(issue_num) and n.get("comment") == cid) or str(n.get("ref", "")).endswith(f"#{int(issue_num)}/{cid}") or (cid == 0 and str(n.get("ref", "")).endswith(f"#{int(issue_num)}"))), None)
        return next((n for n in nodes if n.get("comment") == cid or str(n.get("ref", "")).endswith(f"/{cid}")), None)
    if nid:
        return next((n for n in nodes if n["id"] == nid), None)
    return nodes[-1] if default_last else nodes[0]


def star_url(slug=None, nid=None, repo=None, issue=None, comment=None, hub_repo=None, host="github"):
    eff_host = normalize_host(host)
    eff_hub = hub_repo or HUB.get("repo") or repo or ""
    site = HUB.get("site")
    if not site and eff_hub and "/" in eff_hub:
        owner, name = eff_hub.split("/", 1)
        site = f"https://{owner.lower()}.github.io/{name}/"
    if not site:
        return None
    q = {}
    if slug:
        q["seed"] = slug
    if eff_host == "gitcode":
        q["host"] = "gitcode"
    if repo and (eff_host == "gitcode" or (HUB.get("repo") and repo != HUB.get("repo")) or not HUB.get("repo")):
        q["repo"] = repo
    if issue is not None:
        q["issue"] = str(int(issue))
    if comment is not None and int(comment) > 0:
        q["comment"] = str(int(comment))
    if nid and nid != "R-001":
        q["me"] = nid
    return site + ("?" + urllib.parse.urlencode(q) if q else "")


def parse_issue_url(url):
    m = re.match(r"^https://(github|gitcode|atomgit)\.com/([^/]+/[^/]+)/issues/(\d+)(?:(?:\?comment_id=|#(?:issuecomment-|note_|comment[-_]))(\d+))?", url)
    if not m:
        return None
    return normalize_host(m.group(1)), m.group(2), int(m.group(3)), (int(m.group(4)) if m.group(4) else None)


def cmd_find(args):
    if not args:
        die("用法：relay.py find 火种名 [R-001]  或  relay.py find <星图或 issue 链接>")
    slug = repo = hub_arg = nid = target_ref = host_arg = None
    issue_num = comment_id = None
    default_last = False

    im = parse_issue_url(args[0])
    if im:
        host_arg, repo, issue_num, cid_hit = im
        if cid_hit is not None:
            comment_id = cid_hit
        elif len(args) > 1:
            nid = args[1]
        else:
            default_last = True
    elif args[0].startswith("http://") or args[0].startswith("https://"):
        parsed = urllib.parse.urlparse(args[0])
        q = urllib.parse.parse_qs(parsed.query)
        slug = (q.get("seed") or [None])[0]
        repo = (q.get("repo") or [None])[0]
        hub_arg = (q.get("hub") or [None])[0]
        host_arg = (q.get("host") or [None])[0]
        nid = (q.get("me") or [None])[0] or (args[1] if len(args) > 1 else None)
        target_ref = (q.get("ref") or [None])[0]
        q_issue = (q.get("issue") or [None])[0]
        q_comment = (q.get("comment") or [None])[0]
        if q_issue:
            if not q_issue.isdigit():
                die("链接里的 issue= 必须是数字。")
            issue_num = int(q_issue)
        if q_comment:
            if not q_comment.isdigit():
                die("链接里的 comment= 必须是数字。")
            comment_id = int(q_comment)
        if not slug and issue_num is None:
            die("链接里没有 seed= 也没有 issue=，没法找。")
        default_last = not (nid or target_ref or comment_id is not None)
    else:
        slug, issue_num, host_arg, repo = resolve_slug_or_issue(args[0])
        nid = args[1] if len(args) > 1 else "R-001"

    canonical_slug, c, nodes, _ = resolve_chain(
        slug=slug, repo=repo, issue_num=issue_num, hub_repo=hub_arg, allow_hub_scan=True, host=host_arg
    )
    if not nodes:
        die("这里还没有人放火种。")
    node = resolve_target_node(nodes, nid=nid, ref=target_ref, issue_num=issue_num, comment_id=comment_id, default_last=default_last)
    if not node:
        which = target_ref or (f"comment {comment_id}" if comment_id is not None else nid)
        die(f"{c['title']} 里找不到 {which}，现在一共 {len(nodes)} 棒。")
    path, cur = [], node
    while cur:
        path.insert(0, cur)
        cur = next((x for x in nodes if x["id"] == cur.get("base")), None)
    taken = {x.get("fills") for x in nodes if x.get("fills")}
    src_ok, src_warnings = validate_source_for_handoff(node)
    last_issue = c["issues"][-1] if c.get("issues") else None
    node_ref_parsed = parse_ref(node.get("ref")) or {}
    node_host = node_ref_parsed.get("host") or (last_issue.get("host") if last_issue else host_arg) or "github"
    node_issue_num = node.get("issue") or (last_issue["number"] if last_issue else None)
    node_repo = node_ref_parsed.get("repo") or (last_issue["repo"] if last_issue else repo)
    out({
        "seed": canonical_slug,
        "title": c["title"],
        "node": node,
        "path": [f"{p['id']} {p.get('by') or p.get('login')}：{p['title']}" for p in path],
        "open_wishes": [w for x in nodes for w in x.get("wishes", []) if w not in taken],
        "issue": last_issue,
        "source_valid": src_ok,
        "source_warnings": src_warnings,
        "star_map": star_url(
            slug=canonical_slug,
            nid=node["id"],
            repo=node_repo,
            issue=node_issue_num,
            comment=node.get("comment"),
            hub_repo=hub_arg,
            host=node_host,
        ),
    })


# ---------------------------------------------------------------- 项目里的记录
def sanitize_remote_url(url):
    if not isinstance(url, str) or not url.strip():
        return None
    m = re.match(r"^(?:git@|https://(?:[^@/]+@)?)([^/:]+)[/:]([^/]+/[^/]+?)(?:\.git)?/?$", url.strip())  # 带令牌的 https 远端也认，令牌不带出去
    candidate_url = f"https://{m.group(1)}/{m.group(2)}" if m else url.strip()
    return normalize_repo_url(candidate_url)


def git_info():
    url = sh("git", "config", "--get", "remote.origin.url") or sh("git", "remote", "get-url", "origin")
    repo_url = sanitize_remote_url(url)
    head = clean_commit(sh("git", "rev-parse", "HEAD"))
    branch = sh("git", "rev-parse", "--abbrev-ref", "HEAD") or None
    return {"repo_url": repo_url, "commit": head, "branch": branch}


def git_remotes():
    """列出本地所有 git remote（已剥离 URL 中可能嵌入的用户名/令牌，绝不泄露凭据）。"""
    remotes = {}
    for name in sh("git", "remote").splitlines():
        name = name.strip()
        if not name:
            continue
        raw = sh("git", "config", "--get", f"remote.{name}.url") or sh("git", "remote", "get-url", name)
        clean = sanitize_remote_url(raw)
        if clean:
            remotes[name] = {"url": clean, "host": url_host(clean) or "other"}
    return remotes


def record_target_host(rec):
    if not isinstance(rec, dict):
        return None
    iss = rec.get("issue") if isinstance(rec.get("issue"), dict) else {}
    if iss.get("host"):
        return normalize_host(iss["host"])
    hub = rec.get("hub")
    if hub:
        if hub == hub_repo_for("gitcode"):
            return "gitcode"
        if hub == hub_repo_for("github"):
            return "github"
    return None


def scan_privacy_text(text, include_email=False):
    """扫描文本中的本机路径或个人敏感信息；只返回类别名，绝不回显命中的明文。"""
    hits = []
    if not isinstance(text, str) or not text:
        return hits
    if LOCAL_HOME_PATH_RE.search(text):
        hits.append("本机用户目录路径")
    if CN_PHONE_RE.search(text):
        hits.append("疑似手机号")
    if CN_ID_RE.search(text):
        hits.append("疑似身份证号")
    if include_email:
        emails = [
            e for e in EMAIL_RE.findall(text)
            if not re.search(r"(?:users\.noreply\.|noreply@|@example\.(?:com|org|net)$)", e, re.I)
        ]
        if emails:
            hits.append("疑似个人邮箱")
    return hits


def head_file(relpath):
    r = run_git("show", f"HEAD:{relpath}")
    if r is None or r.returncode != 0:
        return None
    return r.stdout


def license_name():
    for f in ("LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING"):
        if Path(f).exists():
            head = Path(f).read_text(encoding="utf-8", errors="ignore")[:400]
            flat = re.sub(r"[\s-]", "", head.lower())
            if "creativecommons" in flat and "attribution" in flat:  # 文章、PPT、视频、设计常用 CC
                tag = "CC BY" + ("-NC" if "noncommercial" in flat else "") + ("-SA" if "sharealike" in flat else "") + ("-ND" if "noderivatives" in flat else "")
                return tag + (" 4.0" if "4.0" in head else "")
            for name in ("MIT", "Apache", "GPL", "BSD", "MPL", "Unlicense", "CC0"):
                if name.lower() in head.lower():
                    return name
            return f
    return None


def blank_letter_text():
    return "\n\n".join(f"## {s}\n" for s in SECTIONS) + "\n"


def cmd_init(args):
    ap = argparse.ArgumentParser(prog="relay.py init", add_help=True)
    ap.add_argument("--base")
    ap.add_argument("--seed")
    ap.add_argument("--name")
    ap.add_argument("--title")
    ap.add_argument("--by")
    ap.add_argument("--kind", choices=["seed", "continue", "remix"])
    ap.add_argument("--quote")
    ap.add_argument("--wish-by", dest="wish_by")
    ap.add_argument("--fills")
    ap.add_argument("--follows")
    ap.add_argument("--form", help="作品是什么：网页、小程序、文章、PPT、视频、海报……8 字以内")
    ap.add_argument("--graft", action="append")
    ap.add_argument("--issue", type=int)
    ap.add_argument("--repo")
    ap.add_argument("--host", choices=["github", "gitcode", "atomgit"])
    ap.add_argument("--reset", action="store_true")
    a = ap.parse_args(args)

    if a.base and not NODE_ID.match(a.base):
        die("--base 要写成 R-001 这样")
    if a.base and a.kind == "seed":
        die("接棒时不能把 --kind 设成 seed，用 continue 或 remix")
    if a.repo and not REPO_SLUG_RE.match(a.repo):
        die("--repo 要写成 owner/name 这样")
    if a.graft:
        for g_id in a.graft:
            if not NODE_ID.match(g_id):
                die("--graft 要写成 R-004 这样")

    REL.mkdir(exist_ok=True)
    existing = json.loads((REL / "relay.json").read_text(encoding="utf-8")) if (REL / "relay.json").exists() else {}

    is_new_baton = (
        not existing
        or a.reset
        or bool(existing.get("id"))
        or (bool(a.base) and (existing.get("kind") == "seed" or existing.get("base") != a.base))
        or (a.kind == "seed" and existing.get("kind") != "seed")
    )

    g = git_info()
    source_meta = {k: v for k, v in g.items() if k in ("repo_url", "branch") and v}

    if is_new_baton:
        kind = (a.kind or "continue") if a.base else "seed"
        # 接既有火种保留 prev_host 防同一条链跨平台分叉；放新火种或 --reset 不继承旧平台，按当前 origin 重新推断
        keep_prev = (not a.reset) and (kind != "seed")
        prev_host = (existing.get("issue", {}).get("host") if isinstance(existing.get("issue"), dict) else None) if keep_prev else None
        eff_host = infer_init_host(a.host, a.repo, prev_host, g["repo_url"])
        hub_repo = a.repo or hub_repo_for(eff_host) or (existing.get("hub") if keep_prev else None) or HUB.get("repo") or None
        seed_slug = a.seed or (existing.get("seed") if keep_prev else None)
        issue_entry = None
        if a.issue is not None:
            issue_entry = {"host": eff_host, "repo": hub_repo, "number": a.issue} if hub_repo else {"host": eff_host, "number": a.issue}
        elif keep_prev and isinstance(existing.get("issue"), dict):
            issue_entry = dict(existing["issue"])
        rec = {
            "version": 1,
            "hub": hub_repo,
            "seed": seed_slug,
            "base": a.base if kind != "seed" else None,
            "kind": kind,
            "title": a.title,
            "by": a.by,
            "name": a.name if kind == "seed" else None,
            "quote": a.quote if kind == "seed" else None,
            "wish_by": a.wish_by if kind != "seed" else None,
            "fills": a.fills if kind != "seed" else None,
            "follows": a.follows,
            "form": a.form,
            "grafts": a.graft[:1] if a.graft else None,
            "license": license_name(),
            "source": source_meta or None,
            "issue": issue_entry,
            "base_commit": g["commit"] if kind != "seed" and g["commit"] else None,
            "id": None,
        }
        rec = {k: v for k, v in rec.items() if v is not None or k == "id"}
    else:
        rec = dict(existing)
        rec["version"] = 1
        if a.host:
            eff_host = normalize_host(a.host)
            rec["hub"] = a.repo or hub_repo_for(eff_host) or rec.get("hub")
            if isinstance(rec.get("issue"), dict):
                rec["issue"] = {**rec["issue"], "host": eff_host, **({"repo": rec["hub"]} if rec.get("hub") else {})}
        elif a.repo:
            rec["hub"] = a.repo
        elif rec.get("kind") == "seed" and not isinstance(rec.get("issue"), dict) and url_host(g["repo_url"]):
            rec["hub"] = hub_repo_for(url_host(g["repo_url"])) or rec.get("hub")
        elif not rec.get("hub") and HUB.get("repo"):
            rec["hub"] = HUB.get("repo")
        if a.seed:
            rec["seed"] = a.seed
        if a.base:
            rec["base"] = a.base
            if rec.get("kind") == "seed":
                rec["kind"] = "continue"
        if a.kind:
            if a.kind == "seed" and rec.get("base"):
                die("当前记录是接棒，不能把 --kind 改回 seed")
            rec["kind"] = a.kind
        for field in ("title", "by", "name", "quote", "wish_by", "fills", "follows", "form"):
            val = getattr(a, field)
            if val is not None:
                rec[field] = val
        if a.graft:
            rec["grafts"] = a.graft[:1]
        if a.issue is not None:
            prev_host = (rec.get("issue", {}).get("host") if isinstance(rec.get("issue"), dict) else None) if rec.get("kind") != "seed" else None
            eff_host = infer_init_host(a.host, a.repo, prev_host, g["repo_url"])
            hub_repo = a.repo or hub_repo_for(eff_host) or rec.get("hub") or HUB.get("repo")
            rec["hub"] = hub_repo or rec.get("hub")
            rec["issue"] = {"host": eff_host, "repo": hub_repo, "number": a.issue} if hub_repo else {"host": eff_host, "number": a.issue}
        lic = license_name()
        if lic:
            rec["license"] = lic
        if source_meta:
            rec["source"] = source_meta
        elif isinstance(rec.get("source"), dict):
            rec["source"].pop("commit", None)
        rec.setdefault("id", None)

    (REL / "relay.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    letter_path = REL / "letter.md"
    letter_reset = False
    if not letter_path.exists():
        letter_path.write_text(blank_letter_text(), encoding="utf-8")
    elif is_new_baton:
        head_ltr = head_file(".relay/letter.md")
        cur_ltr = letter_path.read_text(encoding="utf-8")
        if head_ltr is not None and cur_ltr == head_ltr:
            letter_path.write_text(blank_letter_text(), encoding="utf-8")
            letter_reset = True

    res = dict(rec)
    if letter_reset:
        res["letter_reset"] = True
    remote_h = url_host(g["repo_url"])
    target_h = record_target_host(rec)
    if remote_h and target_h and remote_h != target_h:
        if rec.get("kind") == "seed":
            res["platform_notice"] = f"注意：当前远端 origin 在 {remote_h}，但登记处选了 {target_h}；放新火种建议保持同一平台，可加 --host {remote_h}。"
        else:
            res["platform_notice"] = f"提示：这条火种登记在 {target_h}（已保留原链平台防止分叉），你当前远端 origin 在 {remote_h}；交棒评论仍需发到 {target_h} 登记处。"
    out(res)


def read_letter(text=None):
    if text is None:
        f = REL / "letter.md"
        if not f.exists():
            return None, ["没有 .relay/letter.md，先写信"]
        text = f.read_text(encoding="utf-8")
    cleaned_text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    parts, cur, problems = {}, None, []
    for line in cleaned_text.splitlines():
        h = re.match(r"^##\s+(.+?)\s*$", line)
        if h:
            cur = h.group(1)
            parts[cur] = []
        elif cur is not None:
            item = re.sub(r"^\s*[-*•]+\s*", "", line.strip()).strip()
            if not item:
                continue
            if PLACEHOLDER_LINE.match(item):
                problems.append(f"「{cur}」里有未填写的占位行")
                continue
            parts[cur].append(item)
    for sec in SECTIONS:
        if sec not in parts:
            problems.append(f"信里缺「{sec}」这一段")
        elif len(parts[sec]) > 3:
            problems.append(f"「{sec}」超过三句了")
    for req in REQUIRED_SECTIONS:
        if req in parts and not parts[req]:
            problems.append(f"「{req}」还没写内容")
    return parts, problems


def cmd_check(_):
    res, warnings = [], []
    add = lambda ok, what: res.append({"ok": ok, "what": what})
    rec = json.loads((REL / "relay.json").read_text(encoding="utf-8")) if (REL / "relay.json").exists() else {}
    parts, probs = read_letter()
    add(not probs, "信的内容与三段格式" + ("" if not probs else "：" + "；".join(probs)))
    lic = license_name()
    add(bool(lic), f"许可证：{lic}" if lic else "没有许可证（建议补一个 MIT，问过用户再加）")
    files = sh("git", "ls-files").splitlines()
    leaked, project_privacy = [], []
    for f in files:
        p = Path(f)
        if not p.is_file() or p.stat().st_size > 1_000_000:
            continue
        try:
            txt = p.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        if SECRET.search(txt):
            leaked.append(f)
        if not f.startswith(".relay/") and p.name != "relay.py" and p.stat().st_size <= 512_000:
            ph = scan_privacy_text(txt, include_email=False)
            if ph:
                project_privacy.append(f"{f}（{'/'.join(ph)}）")
    add(not leaked, "没有发现密钥或含凭据链接" if not leaked else "这些文件里像是有密钥或带凭据的链接：" + "、".join(leaked[:5]))
    big = [f"{f}（{Path(f).stat().st_size // 1_000_000} MB）" for f in files if Path(f).is_file() and Path(f).stat().st_size > 50_000_000]
    add(not big, "没有超过 50 MB 的文件" if not big else "这些文件太大，平台可能拒收，也不好接（视频放压缩过的成片，原始素材写进信里说去哪拿）：" + "、".join(big[:5]))
    sensitive_tracked = [f for f in files if SENSITIVE_FILE_RE.search(f) and not SAFE_EXAMPLE_RE.search(f)]
    add(not sensitive_tracked, "敏感凭据与密钥文件没有进仓库" if not sensitive_tracked else "这些敏感凭据/密钥文件进了仓库（请移出并加入 .gitignore）：" + "、".join(sensitive_tracked[:5]))

    relay_privacy = []
    letter_has_email = False
    for rf in (".relay/letter.md", ".relay/relay.json"):
        rp = Path(rf)
        if rp.is_file():
            try:
                rtxt = rp.read_text(encoding="utf-8")
            except OSError:
                continue
            hits = scan_privacy_text(rtxt, include_email=False)
            if hits:
                relay_privacy.append(f"{rf}（{'/'.join(hits)}）")
            if rf == ".relay/letter.md" and "疑似个人邮箱" in scan_privacy_text(rtxt, include_email=True):
                letter_has_email = True
    add(
        not relay_privacy,
        "登记记录与信里没有发现本机路径、手机号或身份证号" if not relay_privacy else "登记后会公开展示，请先清理这些隐私内容：" + "、".join(relay_privacy),
    )
    if letter_has_email:
        warnings.append("信里疑似包含个人邮箱（登记后公开可见，确认是否需要保留）")
    if project_privacy:
        warnings.append("这些文件里疑似包含本机目录路径、手机号或身份证号（公开仓库所有人可见，建议先脱敏）：" + "、".join(project_privacy[:5]))
    git_email = sh("git", "config", "--get", "user.email")
    if git_email and not re.search(r"(?:users\.noreply\.|noreply@|@example\.(?:com|org|net)$)", git_email, re.I):
        warnings.append("当前 git 提交邮箱不是平台 noreply 邮箱（推送后提交记录会公开显示邮箱，不想公开可改用平台 noreply 邮箱）")

    g = git_info()
    add(bool(g["repo_url"]), f"远端仓库：{g['repo_url']}" if g["repo_url"] else "还没有合法的 https:// 远端仓库（问过用户再建）")
    remote_h = url_host(g["repo_url"])
    target_h = record_target_host(rec)
    if remote_h and target_h and remote_h != target_h:
        if rec.get("kind") == "seed":
            add(False, f"平台不一致：作品远端在 {remote_h}，但登记处选了 {target_h}（放新火种请保持在同一平台，不要混用）")
        else:
            warnings.append(f"跨平台接棒提醒：火种登记在 {target_h}，你当前作品远端在 {remote_h}；登记评论仍需发到 {target_h}，确认没选错平台")
    remotes = git_remotes()
    if len({r["host"] for r in remotes.values() if r["host"] in ("github", "gitcode")}) > 1:
        warnings.append(f"当前仓库同时配了多个平台的远端（{'、'.join(remotes.keys())}），只推 origin（{g['repo_url']}），不要同时推两个平台")

    dirty = sh("git", "status", "--porcelain")
    add(not dirty, "改动都提交了" if not dirty else "还有没提交的改动")
    has_head_relay = head_file(".relay/relay.json") is not None and head_file(".relay/letter.md") is not None
    add(has_head_relay, "当前提交包含 .relay/relay.json 和 .relay/letter.md" if has_head_relay else "当前提交 HEAD 里还没有 .relay/relay.json 或 .relay/letter.md（先 git add .relay && git commit）")
    if rec.get("base_commit") and g["commit"]:
        add(g["commit"] != rec["base_commit"], "已经产出新提交" if g["commit"] != rec["base_commit"] else "当前 HEAD 仍是上一棒的提交，还没提交你的改动和信")
    m = re.match(r"^https://github\.com/([^/]+/[^/]+)$", g["repo_url"] or "")
    if m and g["commit"]:
        try:
            info = get(f"{GITHUB_API}/repos/{m.group(1)}")
            add(not info.get("private"), "仓库是公开的" if not info.get("private") else "仓库是私有的，别人接不了")
            try:
                get(f"{GITHUB_API}/repos/{m.group(1)}/commits/{g['commit']}")
                add(True, f"提交 {g['commit'][:7]} 已经推上去了")
            except urllib.error.HTTPError:
                add(False, f"提交 {g['commit'][:7]} 还没推上去")
        except urllib.error.HTTPError:
            add(False, "读不到这个仓库：没公开，或者地址不对")
        except NET_ERR:
            add(False, "没网或访问超时，仓库是否公开、提交是否推送没核对")
    elif re.match(r"^https://(gitcode|atomgit)\.com/([^/]+/[^/]+)$", g["repo_url"] or "") and g["commit"]:
        # GitCode / AtomGit 底层同源，查仓库信息要登录，但公开仓库的提交不登录也能读：读得到就说明仓库公开、提交已推上去
        mg = re.match(r"^https://(gitcode|atomgit)\.com/([^/]+/[^/]+)$", g["repo_url"])
        dom, gc = mg.group(1), mg.group(2)
        label = "AtomGit" if dom == "atomgit" else "GitCode"
        api = ATOMGIT_API if dom == "atomgit" else GITCODE_API
        try:
            get(f"{api}/repos/{gc}/commits/{g['commit']}")
            add(True, f"{label} 上不登录也能看到提交 {g['commit'][:7]}：仓库是公开的，提交已经推上去了")
        except urllib.error.HTTPError:
            add(False, f"{label} 上不登录看不到提交 {g['commit'][:7]}：仓库还没公开，或者还没推上去")
        except NET_ERR:
            add(False, f"连不上 {label} 或访问超时，仓库是否公开、提交是否推送没核对")
    elif g["repo_url"]:
        add(False, "不是 GitHub、GitCode 或 AtomGit 仓库，是否公开、提交是否推送没核对（请用户自己看一眼）")
    out({"pass": all(r["ok"] for r in res), "repo_url": g["repo_url"], "commit": g["commit"], "checks": res, "warnings": warnings})


def payload():
    if not (REL / "relay.json").exists():
        die("先跑 relay.py init")
    rec = json.loads((REL / "relay.json").read_text(encoding="utf-8"))
    if sh("git", "status", "--porcelain"):
        die("还有没提交的改动（包括代码或 .relay/）。请先提交并推送，再生成登记正文。")
    g = git_info()
    if not g["commit"]:
        die("当前目录还没有 git 提交，请先提交代码和 .relay/。")
    if not g["repo_url"]:
        die("还没有合法的 https:// 远端仓库地址（git remote origin）。")
    if rec.get("base_commit") and g["commit"] == rec["base_commit"]:
        die("当前 HEAD 仍是上一棒的提交，请先提交你的改动和信，再生成登记正文。")
    head_rel = head_file(".relay/relay.json")
    if head_rel is None:
        die("当前提交 HEAD 里没有 .relay/relay.json，请先 git add .relay && git commit。")
    head_ltr = head_file(".relay/letter.md")
    if head_ltr is None:
        die("当前提交 HEAD 里没有 .relay/letter.md，请先 git add .relay && git commit。")
    if SECRET.search(head_ltr) or SECRET.search(head_rel):
        die("登记记录或信里疑似包含密钥或令牌，请先清理并重新提交后再生成登记正文。")
    priv_hits = scan_privacy_text(head_ltr, include_email=False) + scan_privacy_text(head_rel, include_email=False)
    if priv_hits:
        die("登记记录或信里疑似包含隐私信息（" + "、".join(dict.fromkeys(priv_hits)) + "），登记后会公开展示，请清理并重新提交后再生成登记正文。")
    parts, probs = read_letter(head_ltr)
    if probs:
        die("；".join(probs))
    title = clean_str(rec.get("title"), 40)
    if not title:
        die(".relay/relay.json 里缺 title：这一棒做了什么，一句话")
    p = {
        "version": 1,
        "kind": rec["kind"] if rec.get("kind") in ("continue", "remix") else None,
        "base": rec.get("base"),
        "title": title,
        "by": clean_str(rec.get("by"), 20),
        "source": {"repo_url": g["repo_url"], "commit": g["commit"]},
        "letter": {
            "at": " ".join(parts[SECTIONS[0]]) or None,
            "pit": " ".join(parts[SECTIONS[1]]) or None,
            "next": "；".join(parts[SECTIONS[2]]) or None,
        },
        "wishes": [w[:16] for w in parts[SECTIONS[2]]][:3],
        "wish_by": clean_str(rec.get("wish_by"), 20),
        "fills": clean_str(rec.get("fills"), 16),
        "form": clean_str(rec.get("form"), 8),
        "grafts": rec.get("grafts"),
    }
    p["letter"] = {k: v[:200] for k, v in p["letter"].items() if v}
    return rec, {k: v for k, v in p.items() if v not in (None, [], {})}


def cmd_comment(_):
    rec, p = payload()
    if rec.get("kind") == "seed":
        die("这是火种，用 relay.py seed-issue")
    if not rec.get("base") or not NODE_ID.match(rec["base"]):
        die(".relay/relay.json 里缺合法的 base（形如 R-001）")
    print("/relay\n```json\n" + json.dumps(p, ensure_ascii=False, indent=1) + "\n```")


def cmd_seed_issue(_):
    rec, p = payload()
    if rec.get("kind") != "seed":
        die("这是接棒记录，用 relay.py comment")
    p.pop("base", None)
    p.pop("kind", None)
    p.update({k: v for k, v in {"slug": rec.get("seed"), "name": rec.get("name"), "quote": rec.get("quote")}.items() if v})
    print("/seed\n```json\n" + json.dumps(p, ensure_ascii=False, indent=1) + "\n```")


def cmd_number(args):
    ap = argparse.ArgumentParser(prog="relay.py number", add_help=True)
    ap.add_argument("target", help="登记评论的链接、火种 issue 链接或评论 id")
    ap.add_argument("--issue", type=int)
    ap.add_argument("--repo")
    ap.add_argument("--host", choices=["github", "gitcode", "atomgit"])
    a = ap.parse_args(args)

    if not (REL / "relay.json").exists():
        die("没有 .relay/relay.json，先跑 relay.py init")
    rec = json.loads((REL / "relay.json").read_text(encoding="utf-8"))

    host = infer_init_host(a.host, a.repo, (rec.get("issue") or {}).get("host"), git_info()["repo_url"])
    repo = a.repo or (rec.get("issue") or {}).get("repo") or hub_repo_for(host) or rec.get("hub")
    issue_num = a.issue if a.issue is not None else (rec.get("issue") or {}).get("number")
    cid = None

    im = parse_issue_url(a.target)
    if im:
        host, repo, issue_num, cid_hit = im
        cid = cid_hit if cid_hit is not None else 0
    elif re.match(r"^\d+$", a.target.strip()):
        cid = int(a.target.strip())
    else:
        m = re.search(r"(?:issuecomment-|note_|comment[-_]|comment_id=)(\d+)", a.target)
        if m:
            cid = int(m.group(1))
        else:
            die("用法：relay.py number <评论链接 | 火种 issue 链接 | 评论 id>")

    if not repo:
        repo = hub_repo_for(host)
    reg_hub = hub_repo_for(host) or repo
    canonical_slug, c, nodes, live_err = resolve_chain(
        slug=rec.get("seed"),
        repo=repo,
        issue_num=issue_num,
        hub_repo=reg_hub,
        allow_hub_scan=True,
        host=host,
    )
    hit = resolve_target_node(nodes, issue_num=issue_num, comment_id=cid)
    if not hit:
        if live_err:
            die("连不上平台 API 补读最新评论，稍后再试一次。")
        die("没在链上找到这条记录：base 写错了、JSON 坏了，或者还没发到对应的火种 issue。")

    parsed = parse_ref(hit.get("ref")) or {}
    hit_host = parsed.get("host") or host or (c["issues"][-1].get("host") if c.get("issues") else "github")
    hit_repo = parsed.get("repo") or repo or (c["issues"][-1]["repo"] if c.get("issues") else None)
    hit_issue = parsed.get("issue") or issue_num or (c["issues"][-1]["number"] if c.get("issues") else None)
    hit_comment = hit.get("comment", parsed.get("comment", cid))

    rec["id"] = hit["id"]
    if hit.get("ref"):
        rec["ref"] = hit["ref"]
    rec["comment"] = hit_comment
    if canonical_slug:
        rec["seed"] = canonical_slug
    if hit_issue is not None:
        rec["issue"] = {"host": normalize_host(hit_host), "repo": hit_repo, "number": int(hit_issue)}
    (REL / "relay.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    out({
        "id": hit["id"],
        "ref": hit.get("ref"),
        "seed": rec.get("seed"),
        "issue": rec.get("issue"),
        "star_map": star_url(
            slug=rec.get("seed"),
            nid=hit["id"],
            repo=hit_repo,
            issue=hit_issue,
            comment=hit_comment,
            host=hit_host,
        ),
    })


def cmd_card(_):
    rec = json.loads((REL / "relay.json").read_text(encoding="utf-8")) if (REL / "relay.json").exists() else {}
    iss = rec.get("issue") if isinstance(rec.get("issue"), dict) else {}
    url = None
    if rec.get("seed") or iss.get("number") is not None:
        url = star_url(
            slug=rec.get("seed"),
            nid=rec.get("id"),
            repo=iss.get("repo") or rec.get("hub"),
            issue=iss.get("number"),
            comment=rec.get("comment"),
            host=iss.get("host", "github"),
        )
    sep = "&" if url and "?" in url else "?"
    out({
        "star_map": url,
        "styles": {k: (url + f"{sep}style={k}") if url else None for k in ("lamp", "industrial", "draft")},
        "how": "打开链接：「存图」得到封面，「录视频」得到带配乐的视频；要逐帧精确的视频，用登记处仓库里的 tools/video/render.mjs",
    })


def cmd_hello(args):
    ap = argparse.ArgumentParser(prog="relay.py hello", add_help=True)
    ap.add_argument("--offline", action="store_true", help="不去登记处读现在有哪些火种")
    a = ap.parse_args(args)

    marker = STATE_DIR / "seen"
    first_time = not marker.exists()
    try:
        STATE_DIR.mkdir(parents=True, exist_ok=True)
        if first_time:
            marker.write_text(datetime.now(timezone.utc).replace(microsecond=0).isoformat() + "\n", encoding="utf-8")
    except OSError:
        pass

    in_repo = sh("git", "rev-parse", "--is-inside-work-tree") == "true"
    rec = {}
    if (REL / "relay.json").exists():
        try:
            rec = json.loads((REL / "relay.json").read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            rec = {}
    if rec:
        first_time = False  # 这个项目里已经传过火，不是第一次
    project = {
        "in_repo": in_repo,
        "remote": git_info()["repo_url"] if in_repo else None,
        "has_changes": bool(sh("git", "status", "--porcelain")) if in_repo else None,
        "relay": {k: rec.get(k) for k in ("kind", "seed", "base", "id", "title") if rec.get(k)} or None,
    }

    site = HUB.get("site") or None
    local = HERE.parent / "assets" / "cover.jpg"
    intro = {
        "cover": (site + "preview/cover.jpg") if site else None,
        "motion": (site + "preview/relay.gif") if site else None,
        "cover_local": str(local) if local.exists() else None,
        "demo": site,
    }

    seeds, seeds_err = [], None
    if not a.offline:
        idx = fetch_index()
        if idx is None:
            seeds_err = "读不到登记处，可能没网"
        for s in sorted((idx or {}).get("seeds", []), key=lambda s: -int(s.get("count") or 0))[:5]:
            if not isinstance(s, dict) or not s.get("title"):
                continue
            iss = (s.get("issues") or [{}])[0] if isinstance(s.get("issues"), list) else {}
            n = int(s.get("count") or 0)
            seeds.append({
                "title": s["title"],
                "batons": n,
                "say": f"接 {s['title']} R-{n:03d}" if n else None,
                "star_map": star_url(slug=s.get("slug"), host=iss.get("host") or "github",
                                     repo=iss.get("repo") if iss.get("host") == "gitcode" else None),
            })

    out({
        "first_time": first_time,
        "intro": intro,
        "seeds": seeds,
        "seeds_error": seeds_err,
        "project": project,
        "default_host": default_hub_host(),
        "hubs": {h: {"repo": r, "issues": f"https://{h}.com/{r}/issues"} for h, r in configured_hubs().items()},
    })


def check_ag_auth(ag_bin):
    """ag auth status 不校验令牌真伪，需再跑 ag api /user 实测；绝不输出用户隐私字段或令牌。"""
    if not ag_bin:
        return False, None
    try:
        r = subprocess.run([ag_bin, "auth", "status"], capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return False, "ag auth status 执行失败或超时"
    if r.returncode != 0:
        return False, None
    try:
        u = subprocess.run([ag_bin, "api", "/user"], capture_output=True, text=True, timeout=8)
    except subprocess.TimeoutExpired:
        return False, "ag api /user 校验超时（网络不通，无法确认令牌是否有效）"
    except OSError:
        return False, "ag api /user 执行失败"
    combined = (u.stdout or "") + "\n" + (u.stderr or "")
    if re.search(r"\b401\b|unauthorized|invalid[_\s-]*token|expired", combined, re.I):
        return False, "ag 本地显示已登录，但 ag api /user 返回 401/未授权（令牌无效或已过期，请重新登录并用 ag api /user 校验）"
    data = None
    m = re.search(r"\{.*\}", u.stdout or "", re.S)
    if m:
        try:
            data = json.loads(m.group(0))
        except json.JSONDecodeError:
            data = None
    if isinstance(data, dict) and (data.get("login") or data.get("id") or data.get("username")):
        return True, None
    if u.returncode != 0:
        return False, "ag 本地显示已登录，但 ag api /user 校验未通过（令牌可能无效或网络异常）"
    return False, "ag api /user 未返回有效用户信息，请手动运行 ag api /user 确认令牌有效"


def cmd_env(_):
    probe_timeout = min(REGISTRY_TIMEOUT, 6)
    online = True
    try:
        urllib.request.urlopen(GITHUB_API, timeout=probe_timeout)
    except Exception:
        online = False
    gitcode = True
    try:
        urllib.request.urlopen("https://gitcode.com", timeout=probe_timeout)
    except Exception:
        gitcode = False
    atomgit = True
    try:
        urllib.request.urlopen("https://atomgit.com", timeout=probe_timeout)
    except Exception:
        atomgit = False
    gh = False
    if shutil.which("gh"):
        try:
            r = subprocess.run(["gh", "auth", "status"], capture_output=True, text=True, timeout=10)
            gh = r.returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            gh = False
    gc_bin = shutil.which("gitcode") or shutil.which("gc")
    gc_logged = False
    if gc_bin:
        try:
            r = subprocess.run([gc_bin, "auth", "status", "--no-interactive"], capture_output=True, text=True, timeout=10)
            gc_logged = r.returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            gc_logged = False
    ag_bin = shutil.which("ag")
    ag_logged, ag_auth_error = check_ag_auth(ag_bin)
    gc_any = gc_logged or ag_logged
    both_logged = gc_any and gh
    in_repo = sh("git", "rev-parse", "--is-inside-work-tree") == "true"
    remote_url = git_info()["repo_url"] if in_repo else None
    remote_h = url_host(remote_url)
    remotes = git_remotes() if in_repo else {}
    multi_platform_remotes = len({r["host"] for r in remotes.values() if r["host"] in ("github", "gitcode")}) > 1
    platform_hint = None
    if multi_platform_remotes:
        platform_hint = "当前目录配置了多平台远端，只推 origin，不要同时推两个平台"
    elif remote_h:
        platform_hint = f"当前目录已有 {remote_h} 远端，放新火种直接跟随它，不要再推另一平台"
    elif both_logged:
        platform_hint = "本机同时登录了 GitCode/AtomGit 和 GitHub，新建仓库前先问用户二选一，绝不同时推两个平台"
    out({
        "git": bool(shutil.which("git")),
        "gitcode_cli": bool(gc_bin),
        "gitcode_logged_in": gc_logged,
        "ag_cli": bool(ag_bin),
        "ag_logged_in": ag_logged,
        "ag_auth_error": ag_auth_error,
        "gitcode_any_logged_in": gc_any,
        "gh_logged_in": gh,
        "both_logged_in": both_logged,
        "online": online,
        "gitcode_online": gitcode,
        "atomgit_online": atomgit,
        "remote": remote_url,
        "remote_host": remote_h,
        "all_remotes": remotes,
        "multi_platform_remotes": multi_platform_remotes,
        "platform_hint": platform_hint,
        "in_repo": in_repo,
        "default_host": default_hub_host(),
        "hub": HUB.get("repo") or None,
        "hubs": HUB.get("hubs") or configured_hubs(),
    })


CMDS = {
    "hello": cmd_hello,
    "env": cmd_env,
    "find": cmd_find,
    "init": cmd_init,
    "check": cmd_check,
    "comment": cmd_comment,
    "seed-issue": cmd_seed_issue,
    "number": cmd_number,
    "card": cmd_card,
}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in CMDS:
        print(__doc__)
        sys.exit(0 if len(sys.argv) < 2 else 1)
    CMDS[sys.argv[1]](sys.argv[2:])
