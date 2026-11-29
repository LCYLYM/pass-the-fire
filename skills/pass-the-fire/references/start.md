# 第一次用：账号和放作品的地方

传火要两样东西：一个放作品的公开仓库，一个能在登记处发评论的账号。现在 **GitCode 和 GitHub 两边都有正式登记处**，星图和每日存档统一打通；**默认推荐用 GitCode**（中文界面、国内访问稳、小白最容易上手），习惯 GitHub 的照常用 GitHub。

## 先问一句

「你有 GitCode 或 GitHub 的账号吗？平时在哪个工具里写东西？」

按回答走：

| 情况 | 推荐平台（作品 + 登记处） | 为什么 |
| --- | --- | --- |
| 第一次用、没有账号，或者不太会 git | **GitCode（默认推荐）** | 中文界面，国内打开快，注册简单，一个 GitCode 账号就能从存作品到登记走完全程 |
| 本来就用 GitCode | **GitCode** | 不用换，一个账号走完全程 |
| 在华为码道（CodeArts）、果办（OfficeAce）或其他国内 IDE 里做的 | **GitCode（默认推荐）** | 从国内工具推到 GitCode 和开 issue 网络都更稳，不用折腾 |
| 平时习惯用 GitHub，网络顺畅 | **GitHub** | 按自己习惯来，一个 GitHub 账号同样能走完全程 |

星图、找棒、拉作品、检查，GitCode 和 GitHub 两个平台完全互通。`relay.py check` 在两个平台上都会真的核对仓库是否公开、提交是否已推上去。

## 两个登记处怎么配合

- 两个登记处地址都在 `references/hub.json` 的 `hubs` 里（`hubs.gitcode` 和 `hubs.github`）。
- **放一颗新火种**：选你用的平台（默认推荐 GitCode）去对应的登记处开 `/seed` issue。
- **接别人已有的火种**：到那颗火种所在的登记处 issue 下发 `/relay` 评论（`relay.py find` 返回的 `issue` 字段会直接告诉你它在 GitCode 还是 GitHub、具体哪个编号）。
- 如果你刚好没有那颗火种所在平台的账号，可以把技能生成的评论全文交给愿意代发的朋友或维护者，`by` 写你自己的名字，星图上显示的还是你。不要假装已经登记了；没发出去就告诉用户「还没登记，评论全文在这里」。

## 新手的路，一步一步（默认走 GitCode）

每一步要执行的命令，先给用户看，说可以再跑。

1. 跑 `python3 scripts/relay.py env`：看有没有 git、`gitcode` / `gh`、能不能连上 GitCode 和 GitHub、当前目录有没有远端仓库。
2. 没有 git：告诉用户去装（Windows 装 Git for Windows，Mac 在终端里输 `git` 会提示安装），装好再继续。
3. 作品还不在一个文件夹里：帮他建一个，把作品和一个 README 放进去。非代码作品按 [works.md](works.md) 放原文件和预览。
4. 先在本地存一版：`git init`、`git add .`、`git commit -m "第一版"`。
5. 建公开仓库，推上去：
   - **GitCode（默认推荐）**：有 `gitcode` CLI 就 `gitcode repo create <名字> --public --no-interactive`；没有就打开 gitcode.com，注册登录，新建仓库，选「公开」（不要勾「初始化 README」，本地已经有了），照页面给的推送命令推上去。
   - **GitHub（习惯 GitHub 的用户）**：有 `gh` 就 `gh repo create <名字> --public --source . --push`；没有就在 github.com 新建公开仓库，按页面给的命令推。
   - 推送要密码时，按平台提示用访问令牌，不是登录密码。令牌只在用户自己的终端里输，不要让用户把令牌贴进对话。
6. 接着走 SKILL.md 里的「存个档 / 放火种」：写信、`relay.py check`、生成登记正文，发到对应平台登记处。

## 说话

- 不说「仓库」「提交」吓人的时候，可以说「放作品的地方」「存一版」。第一次出现时括号里带一下原词，之后就用原词。
- 用户卡住了，只给下一步，不一次给完十步。
- 不替用户注册账号、不替用户输密码或令牌。
