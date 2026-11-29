# 第一次用：账号和放作品的地方

传火要两样东西：一个放作品的公开仓库，一个能在登记处发评论的账号。现在 **GitCode 和 GitHub 两边都有正式登记处**，星图和每日存档统一打通；**默认推荐用 GitCode**（中文界面、国内访问稳、小白最容易上手），习惯 GitHub 的照常用 GitHub。

## 什么时候问

不在开场问。开场只给看样子、说两句、问想做哪件（SKILL.md「第一次见面」）。等用户选了「放出去」或接完一棒要交出去、`relay.py env` 显示还没有远端仓库，才问：

「要把它放到网上，别人才拿得到。你有 GitCode 或 GitHub 的账号吗？」

他说没有、或者说不清，就直接说：「那用 GitCode 吧，中文界面，几分钟注册好。我一步一步带你。」不要把下面整张表念给他。

他在华为云码道（CodeArts）这类工具里：先说「码道可以一键连接 GitCode，用它自带的连接登录就行」。登录、建仓库、推送都走工具自带的那一套，不用自己敲 git 命令、不用配令牌；下面第 4、5 步只在工具里找不到这个入口时才用。具体按钮在哪，以工具里看到的为准，不要编菜单名字。

按回答走：

| 情况 | 推荐平台（作品 + 登记处） | 为什么 |
| --- | --- | --- |
| 第一次用、没有账号，或者不太会 git | **GitCode（默认推荐）** | 中文界面，国内打开快，注册简单，一个 GitCode 账号就能从存作品到登记走完全程 |
| 本来就用 GitCode | **GitCode** | 不用换，一个账号走完全程 |
| 在华为码道（CodeArts）、果办（OfficeAce）或其他国内 IDE 里做的 | **GitCode（默认推荐）** | 码道这类工具可以一键连接 GitCode，登录、推送都在工具里点，最省事 |
| 平时习惯用 GitHub，网络顺畅 | **GitHub** | 按自己习惯来，一个 GitHub 账号同样能走完全程 |

星图、找棒、拉作品、检查，GitCode 和 GitHub 两个平台完全互通。`relay.py check` 在两个平台上都会真的核对仓库是否公开、提交是否已推上去。

## 两个登记处怎么配合（单平台锁定，绝不混用）

- 两个登记处地址都在 `references/hub.json` 的 `hubs` 里（`hubs.gitcode` 和 `hubs.github`）。
- **一条链、一个作品只走一个平台**：普通作品只推一个公开远端（`origin`），只在一个登记处登记；绝不同时推 GitCode 和 GitHub，也不在两个登记处重复建同一颗火种。
- **双登录电脑怎么选**：如果 `relay.py env` 看到 `both_logged_in: true`（本机同时登录了 GitCode/AtomGit 和 GitHub），而且当前目录还没有 `origin` 远端，先问用户一句二选一再建仓；如果目录里已有 `origin`，放新火种直接跟随 `origin` 所在平台。
- **放一颗新火种**：选定平台（默认推荐 GitCode）去对应的登记处开 `/seed` issue；作品仓库和登记处保持在同一平台。`relay.py init` 放新火种或带 `--reset` 时不继承旧记录的平台，直接按当前 `origin` 推断（从 GitHub 迁到 AtomGit 后重放火种会自动切到 `gitcode`）。
- **接别人已有的火种**：到那颗火种所在的登记处 issue 下发 `/relay` 评论（`relay.py find` 返回的 `issue` 字段会直接告诉你它在 GitCode 还是 GitHub、具体哪个编号）。接既有火种时 `relay.py init` 有意保留原火种所在平台（`prev_host` 优先于本地远端），防止同一条链被拆到两个平台分叉。
- 如果你刚好没有那颗火种所在平台的账号，可以把技能生成的评论全文交给愿意代发的朋友或维护者，`by` 写你自己的名字，星图上显示的还是你。不要假装已经登记了；没发出去就告诉用户「还没登记，评论全文在这里」。

## 公开前的隐私自查

- `relay.py` 只在本地运行，没有任何遥测、埋点或后台上报；公开出去的只有你确认推送的仓库内容，以及你确认发出的登记正文（标题、昵称、公开仓库地址、提交号、信）。
- `relay.py check` 会自动拦截密钥、含凭据链接、`.env` / 私钥 / 凭据文件，以及 `.relay/letter.md` 和 `.relay/relay.json` 里的本机目录路径、手机号、身份证号；也会在 `warnings` 里提醒项目文件里的疑似隐私和 git 提交邮箱。
- 推送公开仓库前再提醒用户 4 件事：
  1. 昵称（`by`）用网名或代号就行，不必填真实姓名；
  2. git 提交里的 `user.email` 会公开显示，不想露个人邮箱可改成平台提供的 noreply 邮箱；
  3. `.env`、访问令牌、私钥、`token.json` 等绝不进仓库，也绝不贴进对话；真误提交了要先去平台作废密钥；
  4. 截图、文章、PPT、视频里若有手机号、微信号、二维码、本机目录路径或公司内部信息，先抹掉再推。

## 新手的路，一步一步（默认走 GitCode）

每一步要执行的命令，先给用户看，说可以再跑。

1. 跑 `python3 scripts/relay.py env`：看有没有 git、`gitcode` / `ag` / `gh`、能不能连上 GitCode（AtomGit）和 GitHub、当前目录有没有远端仓库。
2. 没有 git：告诉用户去装（Windows 装 Git for Windows，Mac 在终端里输 `git` 会提示安装），装好再继续。
3. 作品还不在一个文件夹里：帮他建一个，把作品和一个 README 放进去。非代码作品按 [works.md](works.md) 放原文件和预览。
4. 先在本地存一版：`git init`、`git add .`、`git commit -m "第一版"`。
5. 建公开仓库，推上去：
   - **GitCode / AtomGit（默认推荐）**：有 `gitcode` CLI 就 `gitcode repo create <名字> --public --no-interactive`（配置凭据可跑 `gitcode auth setup-git`）；只有 `ag` CLI 就 `ag repo create <owner>/<名字> --public`；都没有就打开 gitcode.com，注册登录，新建仓库，选「公开」（不要勾「初始化 README」，本地已经有了），照页面给的推送命令推上去。
   - **GitHub（习惯 GitHub 的用户）**：有 `gh` 就 `gh repo create <名字> --public --source . --push`；没有就在 github.com 新建公开仓库，按页面给的命令推。
   - 推送要密码时，按平台提示用访问令牌，不是登录密码。令牌只在用户自己的终端里输，不要让用户把令牌贴进对话。
6. 接着走 SKILL.md 里的「存个档 / 放火种」：写信、`relay.py check`、生成登记正文，发到对应平台登记处。

## 如果环境里装的是 `ag` CLI（AtomGit / 容器环境防坑）

部分 Linux 容器或云开发环境预装的是旧版 AtomGit CLI `ag`（如 v0.7.2），与 `gitcode` CLI 有三处实测差异：

1. **登录别用 heredoc，且登录后必须用接口实测**：`cat <<EOF | ag auth login --with-token --force` 会吞换行报错；让用户在自己的终端里用管道登录：`printf '%s' "$AG_TOKEN" | ag auth login --with-token --force`。注意 `ag auth login` 和 `ag auth status` **不会校验令牌真伪**（401 失效令牌也会显示 `✓ Logged in`），登录后紧接着跑 `ag api /user` 确认能正常返回你的用户信息（不要把返回里的邮箱等隐私贴进对话或公开记录）；`relay.py env` 也会自动补做这一步校验并在失效时通过 `ag_auth_error` 报错。
2. **登录后 `git push` 仍可能缺凭据**：`ag` 把令牌存在 `~/.config/ag-cli/token.json`，不会自动配置 git 凭据。如果已装新版 `gitcode`，跑 `gitcode auth setup-git`；只有 `ag` 且 `git push` 报 `could not read Username for 'https://atomgit.com'` 时，可让用户在终端用一次性临时 `GIT_ASKPASS` 注入（运行时从 `~/.config/ag-cli/token.json` 读 `user` 和 `access_token`，脚本权限 `700`、用完 `trap` 删除，严禁把令牌写进仓库或对话）。
3. **`ag issue create` 成功时仍可能打印 `API error: 200 OK`**：只要输出里包含 `html_url` 和 `number` 的 JSON，就代表火种已经建好了，**千万不要重试**（重试会建出重复 issue），直接把里面的 `html_url` 传给 `relay.py number`。发接棒评论用 `ag issue comment create <owner/repo> <编号> -b "..."`。

## 说话

- 不说「仓库」「提交」吓人的时候，可以说「放作品的地方」「存一版」。第一次出现时括号里带一下原词，之后就用原词。
- 用户卡住了，只给下一步，不一次给完十步。
- 不替用户注册账号、不替用户输密码或令牌。
