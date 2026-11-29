# 协议

传火的全部数据都在公开的 issue 和 git 仓库里，没有服务器。

## 三个地方，同一份记录

| 在哪 | 是什么 | 谁写 |
| --- | --- | --- |
| 项目自己的仓库 `.relay/` | `relay.json`（这一棒是谁、接的谁、代码在哪、什么许可、遵循什么）和 `letter.md`（信） | 接棒的人（技能替他写） |
| 登记处的 issue | 一个火种一个 issue，正文 `/seed`；每一棒一条评论，`/relay` | 接棒的人发评论 |
| 登记处的 `registry/` | 每天从 issue 抄一次的永久存档，带哈希链 | GitHub Actions（`archive.yml`） |

星图网页先读存档，再补上存档之后的新评论。没有存档也能直接读一个 issue。

## 火种：开一个 issue

````markdown
/seed
```json
{
  "version": 1,
  "slug": "cat-ledger",
  "name": "猫猫记账本",
  "title": "给两只猫记账的网页",
  "by": "小周",
  "quote": "导出卡住了，我不想再熬了。",
  "source": { "repo_url": "https://github.com/someone/cat-ledger", "commit": "3f2a9c1" },
  "letter": { "at": "…", "pit": "…", "next": "…" },
  "wishes": ["导出", "iOS 日期选择器"]
}
```
````

正文第一行必须是 `/seed`，紧跟一个 json 代码块。这条就是 `R-001`。

## 一棒：在火种 issue 下评论

````markdown
/relay
```json
{
  "version": 1,
  "kind": "continue",
  "base": "R-001",
  "title": "多猫分开记",
  "by": "阿柚",
  "source": { "repo_url": "https://github.com/ayou/cat-ledger", "commit": "8b1e44d" },
  "letter": { "at": "三只猫各有各的账本了。", "pit": "别碰 html2canvas。", "next": "头像还是默认图。" },
  "wishes": ["每只猫的头像", "想要暗色模式"],
  "wish_by": "三猫家长",
  "fills": "导出",
  "grafts": ["R-004"]
}
```
````

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `title` | 是 | 这一棒做了什么，40 字以内 |
| `base` | 是（火种除外） | 接的是哪一棒。找不到的不收 |
| `kind` | 否 | `continue`（默认，接着做）或 `remix`（改成自己的） |
| `source` | 应该填 | 作品在哪个仓库、哪个提交（GitHub、GitCode 或其他公开的 git 托管都行）：`repo_url` 必须是合法的 `https://` 仓库地址，`commit` 必须是 7–40 位十六进制提交号（禁止分支名或参数注入），可选 `path` 必须是安全相对路径 |
| `by` | 否 | 显示的名字，不填用账号名 |
| `letter` | 否 | 信的三段：`at` 走到哪、`pit` 别踩的坑、`next` 剩下的 |
| `wishes` | 否 | 留下的空位，最多三个，每个 16 字以内 |
| `wish_by` | 否 | 替谁实现了愿望 |
| `fills` | 否 | 填的是哪一个空位（写空位原文） |
| `form` | 否 | 作品是什么，8 字以内：网页、文章、PPT、视频、海报……不填当作没说，星图照常画 |
| `grafts` | 否 | 嫁接来源，只取第一个 |
| `slug` `name` `quote` | 只用于火种 | 存档文件名 / 画面上的名字（16 字）/ 开场的一句原话 |

评论里的文字只当数据读，什么都不会被执行。issue 正文只接受 `/seed`，评论只接受 `/relay`，单条正文长度上限 20000 字符。

## 编号与稳定身份

- 每个火种各自从 `R-001` 数起：issue 正文是 `R-001`，之后每条有效的 `/relay` 评论加一。对外说的时候带上火种名：「接 猫猫记账本 R-007」。
- 存进 `registry/` 以后，编号就不再变了：原评论被改、被删，issue 被关，存档都不动。
- 每条记录都有永久不变的稳定身份 `ref`：火种是 `<host>:owner/repo#<issue>`，接棒是 `<host>:owner/repo#<issue>/<comment_id>`（`<host>` 为 `gitcode` 或 `github`）。分享链接同时携带 `issue` 与 `comment`（GitCode 火种自动带 `host=gitcode`，如 `?seed=<slug>&host=gitcode&repo=...&issue=1&comment=104&me=R-002`），在首次存档前可自动回退直读 issue，存档后即使经历删评、记录者续链或火种名冲突改名，旧链接仍指向同一棒。
- 还没存档的新评论，存档脚本、星图网页和技能按完全一致的规则现算：读取该火种名下**全部**已挂载 issue（GitCode 与 GitHub 均支持）中 `comment.id > last_comment` 的增量评论，统一按 `(created_at, issue_number, comment_id)` 升序合并后再顺序编号。
- `registry/index.json` 为每颗火种记录 `issues`（含 `host`、`repo`、`number` 与开/关状态），便于网页和技能通过 `(host, repo, issue)` 优先命中存档。

## 存档和哈希链

`registry/seeds/<slug>.json`：

```json
{
  "slug": "cat-ledger", "title": "猫猫记账本", "quote": "…",
  "issues": [
    { "host": "github", "repo": "hub/pass-the-fire", "number": 1, "role": "seed", "state": "closed", "last_comment": 2093 },
    { "host": "github", "repo": "hub/pass-the-fire", "number": 7, "role": "recorder", "recorder": "路人", "continues": "9f3c…", "last_comment": 3310 }
  ],
  "nodes": [
    { "id": "R-001", "kind": "seed", "title": "…", "by": "小周", "login": "xz", "ref": "github:hub/pass-the-fire#1", "at": "…", "prev": null, "hash": "…" }
  ],
  "head": "最后一条的 hash"
}
```

每条记录的 `hash = sha256(上一条的 hash + 这条记录去掉 hash 字段后的规范 JSON)`。规范 JSON：键排序、不加空格、中文不转义。任何人都能复算：

```bash
python3 tools/registry/archive.py --repo hub/pass-the-fire --verify
```

## issue 关了怎么办：记录者

原来的 issue 被关了（比如发起人嫌提醒太吵），链不会断：

1. 存档里已经有到关闭那一刻为止的全部记录。
2. 任何人都可以新开一个 issue 当记录者，正文：

````markdown
/seed
```json
{ "version": 1, "title": "接着记", "continues": { "head": "registry 里这条链的 head" } }
```
````

3. 存档脚本核对 `head` 确实在那条链上，就把这个 issue 接到链后面。之后的 `/relay` 评论发在新 issue 下，编号接着往下数。
4. 记录者自己不算一棒，只是换个地方收登记。`head` 对不上的不收。

## 两个平台

传火同时维护 **GitCode / AtomGit（默认推荐，国内访问快、小白友好；`gitcode.com` 与 `atomgit.com` 底层同源互通）** 和 **GitHub** 两个公开登记处仓库：

- 作品可以放在 GitCode、AtomGit、GitHub 或任意公开 git 仓库，`relay.py check` 会对 GitCode、AtomGit 和 GitHub 均做真实公开性与提交核对。
- 登记处两端互通：在 GitCode 或 AtomGit 登记处开的火种 `ref` 统一归一化为 `gitcode:` 开头（避免同一条链在两域名下分裂），在 GitHub 登记处开的火种 `ref` 以 `github:` 开头；星图网页与 `relay.py` 均直接接受 `gitcode` 和 `atomgit` 链接与参数，每日存档 `archive.yml` 也会统一抓取两端 issue 写入同一份 `registry/` 哈希链。
- 同一个火种只在一个平台登记，避免同一条链两头分叉。
