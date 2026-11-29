// 传火 · 链解析与稳定身份协议（纯函数，无 DOM 依赖）。
// 与 tools/registry/archive.py 和 skills/pass-the-fire/scripts/relay.py 保持同一套解析、来源校验、跨 issue 排序与编号规则。
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PTF = root.PTF || {};
    root.PTF.protocol = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const MAX_BODY = 20000;
  const BLOCK = /^\s*\/(seed|relay)\s*```(?:json)?\s*([\s\S]*?)```/;
  const NODE_ID = /^R-\d{3,}$/;
  const COMMIT_RE = /^[0-9a-fA-F]{7,40}$/;
  const REPO_SLUG_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
  const HOST_LABEL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
  const URL_SEG_RE = /^[A-Za-z0-9._][A-Za-z0-9._-]*$/;
  const IPV4_RE = /^\d+(?:\.\d+){3}$/;
  const FORBIDDEN_PATH_RE = /[\x00-\x1f\x7f\\;|&$`'"<>?*]/;
  const REF_RE = /^([a-z0-9-]+):([A-Za-z0-9._-]+\/[A-Za-z0-9._-]+)#(\d+)(?:\/(\d+))?$/;

  const pad = i => 'R-' + String(i).padStart(3, '0');

  function cleanStr(v, maxLen) {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    return t ? t.slice(0, maxLen) : null;
  }

  function isoMs(ts) {
    if (typeof ts !== 'string' || !ts.trim()) return 0;
    const t = Date.parse(ts);
    return Number.isFinite(t) ? t : 0;
  }

  function isValidRepoUrl(v) {
    if (typeof v !== 'string') return false;
    const raw = v.trim();
    if (!raw || raw.length > 200 || !raw.startsWith('https://')) return false;
    if (/[\x00-\x1f\x7f\s@?#\\;|&$`'"<>]/.test(raw)) return false;
    let u;
    try { u = new URL(raw); } catch (e) { return false; }
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || u.port) return false;
    const host = u.hostname.toLowerCase();
    if (!host.includes('.') || IPV4_RE.test(host) || host.includes(':')) return false;
    const labels = host.split('.');
    if (labels.some(l => !HOST_LABEL_RE.test(l))) return false;
    const pathname = u.pathname.replace(/\/+$/, '');
    const segs = pathname.split('/').filter(Boolean);
    if (segs.length < 2) return false;
    for (const seg of segs) {
      if (seg === '.' || seg === '..' || seg.startsWith('-') || !URL_SEG_RE.test(seg)) return false;
    }
    return true;
  }

  function normalizeRepoUrl(v) {
    if (!isValidRepoUrl(v)) return null;
    return v.trim().replace(/\/+$/, '');
  }

  function cleanCommit(v) {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    return COMMIT_RE.test(t) ? t.toLowerCase() : null;
  }

  function cleanSubpath(v) {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    if (!t || t.length > 200 || t.startsWith('/') || t.endsWith('/') || t.startsWith('-')) return null;
    if (FORBIDDEN_PATH_RE.test(t)) return null;
    const segs = t.split('/');
    for (const seg of segs) {
      if (!seg || seg === '.' || seg === '..' || seg.startsWith('-')) return null;
    }
    return t;
  }

  function cleanSource(src) {
    if (!src || typeof src !== 'object' || Array.isArray(src)) return null;
    const repo_url = normalizeRepoUrl(src.repo_url);
    if (!repo_url) return null;
    const out = { repo_url };
    const commit = cleanCommit(src.commit);
    if (commit) out.commit = commit;
    const sub = cleanSubpath(src.path);
    if (sub) out.path = sub;
    return out;
  }

  function parseBlock(body, expectedKind) {
    if (typeof body !== 'string' || body.length > MAX_BODY) return { kind: null, payload: null };
    const m = BLOCK.exec(body);
    if (!m) return { kind: null, payload: null };
    const kind = m[1];
    if (expectedKind && kind !== expectedKind) return { kind, payload: null };
    let p;
    try { p = JSON.parse(m[2]); } catch (e) { return { kind, payload: null }; }
    if (!p || typeof p !== 'object' || Array.isArray(p)) return { kind, payload: null };
    return { kind, payload: p };
  }

  function parseRef(ref) {
    if (typeof ref !== 'string') return null;
    const m = REF_RE.exec(ref);
    if (!m) return null;
    return { host: m[1], repo: m[2], issue: Number(m[3]), cid: m[4] != null ? Number(m[4]) : 0 };
  }

  function makeRef(host, repo, issueNumber, commentId) {
    return commentId ? `${host}:${repo}#${issueNumber}/${commentId}` : `${host}:${repo}#${issueNumber}`;
  }

  function fromRelay(p, login, id, meta) {
    const title = cleanStr(p && p.title, 40);
    if (!title) return null;
    const src = cleanSource(p.source);
    const l = p.letter && typeof p.letter === 'object' && !Array.isArray(p.letter) ? p.letter : null;
    const letter = l ? { at: cleanStr(l.at, 200), pit: cleanStr(l.pit, 200), next: cleanStr(l.next, 200) } : null;
    const hasLetter = letter && (letter.at || letter.pit || letter.next);
    const base = typeof p.base === 'string' && NODE_ID.test(p.base) ? p.base : null;
    const grafts = Array.isArray(p.grafts) ? p.grafts.filter(x => typeof x === 'string' && NODE_ID.test(x)).slice(0, 1) : [];
    const wishes = Array.isArray(p.wishes)
      ? p.wishes.map(w => cleanStr(w, 16)).filter(Boolean).slice(0, 3)
      : [];
    const parsedRef = meta?.ref ? parseRef(meta.ref) : (p.ref ? parseRef(p.ref) : null);
    const ref = meta?.ref || p.ref || null;
    const issue = meta?.issue ?? parsedRef?.issue ?? null;
    const cid = meta?.cid ?? parsedRef?.cid ?? null;
    return {
      id,
      kind: p.kind === 'remix' ? 'remix' : (p.kind === 'seed' ? 'seed' : 'continue'),
      base,
      by: cleanStr(p.by, 20) || (typeof login === 'string' && login.trim() ? login.trim().slice(0, 20) : '匿名'),
      login: login || null,
      title,
      graft: grafts[0] || null,
      wish: cleanStr(p.wish_by, 20),
      fills: cleanStr(p.fills, 16),
      form: cleanStr(p.form, 8),
      letter: hasLetter ? letter : null,
      wishes,
      source: src,
      repo: src ? src.repo_url.replace(/^https?:\/\//, '') + (src.commit ? '@' + src.commit.slice(0, 7) : '') : null,
      ref,
      issue,
      cid,
      hash: p.hash || null,
      live: !!meta?.live,
    };
  }

  function mergeLiveComments(archivedNodes, issueBatches) {
    const out = archivedNodes.map(n => ({ ...n }));
    const ids = new Set(out.map(n => n.id));
    const seen = new Set(out.map(n => n.ref).filter(Boolean));
    const candidates = [];

    for (const batch of issueBatches || []) {
      const host = batch.host || 'github';
      const repo = batch.repo;
      const issueNum = Number(batch.number);
      const watermark = Number(batch.last_comment || 0);
      for (const c of batch.comments || []) {
        const cid = Number(c.id || 0);
        if (!cid || cid <= watermark) continue;
        const ref = makeRef(host, repo, issueNum, cid);
        if (seen.has(ref)) continue;
        candidates.push({ ts: isoMs(c.created_at), issueNum, cid, ref, comment: c });
      }
    }

    candidates.sort((a, b) => (a.ts - b.ts) || (a.issueNum - b.issueNum) || (a.cid - b.cid));

    for (const item of candidates) {
      if (seen.has(item.ref)) continue;
      const { payload } = parseBlock(item.comment.body || '', 'relay');
      if (!payload) continue;
      const nid = pad(out.length + 1);
      const node = fromRelay(payload, item.comment.user?.login || item.comment.login, nid, {
        ref: item.ref,
        issue: item.issueNum,
        cid: item.cid,
        live: true,
      });
      if (!node) continue;
      if (out.length && !ids.has(node.base)) continue;
      if (!out.length) { node.base = null; node.kind = 'seed'; }
      else if (node.kind === 'seed') node.kind = 'continue';
      out.push(node);
      ids.add(nid);
      seen.add(item.ref);
    }
    return out;
  }

  function buildIssueChain(repo, issueNumber, issueInfo, comments, host = 'github') {
    const issueNum = Number(issueNumber);
    const { payload: seedPayload } = parseBlock(issueInfo?.body || '', 'seed');
    if (!seedPayload || seedPayload.continues) return { meta: null, nodes: [] };
    const seedRef = makeRef(host, repo, issueNum, 0);
    const root = fromRelay(seedPayload, issueInfo?.user?.login || issueInfo?.login, pad(1), {
      ref: seedRef,
      issue: issueNum,
      cid: 0,
      live: true,
    });
    if (!root) return { meta: null, nodes: [] };
    root.base = null;
    root.kind = 'seed';
    const nodes = mergeLiveComments([root], [{ host, repo, number: issueNum, last_comment: 0, comments: comments || [] }]);
    const meta = {
      title: cleanStr(seedPayload.name, 16) || cleanStr(issueInfo?.title, 16) || root.title.slice(0, 16),
      quote: cleanStr(seedPayload.quote, 40),
      quoteBy: root.by,
      curated: false,
    };
    return { meta, nodes };
  }

  function findSeedInIndex(indexData, repo, issueNumber, host = 'github') {
    const num = Number(issueNumber);
    if (!indexData || !Array.isArray(indexData.seeds) || !Number.isFinite(num)) return null;
    for (const s of indexData.seeds) {
      if (!Array.isArray(s.issues)) continue;
      for (const i of s.issues) {
        if ((i.host || 'github') === host && i.repo === repo && Number(i.number) === num) return s.slug;
      }
    }
    return null;
  }

  function resolveMeNode(nodes, target) {
    if (!Array.isArray(nodes) || !nodes.length || !target) return null;
    const root = nodes[0];
    const meRef = typeof target.meRef === 'string' && target.meRef.trim() ? target.meRef.trim() : null;
    const hasComment = target.meComment !== null && target.meComment !== undefined && target.meComment !== '';
    const meComment = hasComment && /^\d+$/.test(String(target.meComment)) ? Number(target.meComment) : null;
    const meIssue = target.meIssue != null && /^\d+$/.test(String(target.meIssue)) ? Number(target.meIssue) : null;
    const meId = typeof target.meId === 'string' && target.meId.trim() ? target.meId.trim() : null;

    let hit = null;
    if (meRef) {
      const shortMatch = /^(\d+)\/(\d+)$/.exec(meRef);
      if (shortMatch) {
        const iNum = Number(shortMatch[1]), cNum = Number(shortMatch[2]);
        hit = nodes.find(n => (n.issue === iNum && n.cid === cNum) || (n.ref && n.ref.endsWith(`#${iNum}/${cNum}`))) || null;
      } else {
        hit = nodes.find(n => n.ref === meRef) || null;
      }
      return hit && hit !== root ? hit : null;
    }

    if (hasComment) {
      if (meComment === null || meComment === 0) return null;
      if (meIssue !== null) {
        hit = nodes.find(n => (n.issue === meIssue && n.cid === meComment) || (n.ref && n.ref.endsWith(`#${meIssue}/${meComment}`))) || null;
      } else {
        hit = nodes.find(n => n.cid === meComment || (n.ref && n.ref.endsWith(`/${meComment}`))) || null;
      }
      return hit && hit !== root ? hit : null;
    }

    if (meId) {
      hit = nodes.find(n => n.id === meId) || null;
      return hit && hit !== root ? hit : null;
    }
    return null;
  }

  return {
    MAX_BODY,
    BLOCK,
    NODE_ID,
    COMMIT_RE,
    REPO_SLUG_RE,
    pad,
    cleanStr,
    isoMs,
    isValidRepoUrl,
    normalizeRepoUrl,
    cleanCommit,
    cleanSubpath,
    cleanSource,
    parseBlock,
    parseRef,
    makeRef,
    fromRelay,
    mergeLiveComments,
    buildIssueChain,
    findSeedInIndex,
    resolveMeNode,
  };
});
