<div align="center">

# 传火 pass-the-fire

**分享一个作品或想法，别人可以接着完善，也可以拿去改成自己的。**

每接一棒，星图上亮一颗。聚是一团火，散作满天星。

[打开星图](https://github.syal.site/) · [GitCode 仓库与火种（国内推荐）](https://gitcode.com/2401_88785264/pass-the-fire/issues) · [GitHub 仓库与火种](https://github.com/LCYLYM/pass-the-fire/issues) · [装技能](#装技能)

<img src="site/preview/cover.jpg" alt="传火：分享你的作品和想法，让下一个人接着来。三种画法：灯阵、工业、手稿">

</div>

## 它是怎么传下去的

<p align="center"><img src="site/preview/relay.gif" width="320" alt="一棒一棒亮起来的星图，高潮那一拍红圈荡开"></p>

```mermaid
flowchart LR
  A["小周分享猫猫记账本<br/>留一封信，放出火种"] --> B["阿柚接着做<br/>多猫分开记"]
  A --> C["木木改成自己的<br/>剪成一条视频"]
  B --> D["阿杰把林间的导出搬过来"]
  C --> E["还空着：<br/>视频还没有英文字幕"]
  D --> F["下一棒，你来吗？"]
```

1. **放火种**：分享你的作品或想法，AI 帮你看一遍，写一封三段的信：我走到这里了 / 这个坑别踩 / 剩下的，交给你。
2. **接一棒**：别人说「接 猫猫记账本 R-001」，AI 找到那一棒的作品和信，读给他听，问他从哪件开始。
3. **登记**：做完了在火种的 issue 下留一条评论，星图上就亮了一颗。
4. **出片**：星图一键存封面、录一条卡着配乐的竖屏视频，发小红书，最后一行留口令「接 猫猫记账本 R-012」。

## 能传什么

不只是代码。只要能放进一个公开仓库，别人拿到能接着改，都可以传。

| 作品 | 接着做 | 改成自己的 |
| --- | --- | --- |
| 网页、小工具、脚本 | 补上没做完的功能 | 改成给狗记账、换一套皮肤 |
| 文章、博客 | 接着写下一节 | 改写成另一种口吻、另一个主题 |
| PPT、文档、表格 | 补上没做的那几页 | 拿去讲给另一群人 |
| 视频 | 补字幕、补一段 | 换个剪法、换个配乐 |
| 用代码或 AI 生成的图、视频、小玩意 | 接着调提示词和参数 | 换一个题材重新生成 |
| 海报、设计稿 | 补完剩下的尺寸 | 换一种风格 |

也可以跨着传：一个网页剪成一条视频，一篇文章做成一份 PPT。各类作品在仓库里放什么、用什么许可，见 [skills/pass-the-fire/references/works.md](skills/pass-the-fire/references/works.md)。

## 三种画法

同一条传承链，三种看法。网址加 `?style=industrial` 或 `?style=draft` 切换，「更多」里也能切竖图 3:4 和竖屏 9:16。

<table>
<tr>
<td align="center" width="33%"><img src="site/preview/lamp.jpg" alt="灯阵"><br><b>灯阵</b>（默认）<br>夜里的一片灯，一棒一盏</td>
<td align="center" width="33%"><img src="site/preview/industrial.jpg" alt="工业"><br><b>工业</b><br>平面工艺流程图，一棒一个工位</td>
<td align="center" width="33%"><img src="site/preview/draft.jpg" alt="手稿"><br><b>手稿</b><br>暖白纸上的传承图，一圈一代</td>
</tr>
</table>

<details>
<summary>手稿里每样东西是什么意思</summary>

- 正中间最大的圆是火种，往外每一圈是一代人。
- 黑色实心圆：接着做的人。深绿色：改成自己的。
- 虚线圆和十字：还空着的位子，旁边写着想要什么。
- 圆右上角的红章：这一棒是替某个人做的，有人想要，做出来了。
- 红线：火沿着线从上一棒走到这一棒。

</details>

## 装技能

把 `skills/pass-the-fire/` 整个文件夹放进你的 AI 工具的技能目录（Claude Code 是 `~/.claude/skills/`，其它工具按各自的说明），然后叫它一声，比如「传火是什么」。第一次见面它会先给你看一眼星图，用两句话说清，再问你想先做哪件：放出去、接一棒，还是先看看别人放了什么。回个数字就行。

熟了以后直接说：

| 你说 | 它做 |
| --- | --- |
| 存个档 / 放火种 | 看你的作品和改动，写一封信放在 `.relay/letter.md`，帮你整理到别人能接的程度 |
| 接 猫猫记账本 R-001 | 找到那一棒的作品和信，读给你听，问你从哪件开始 |
| 把 R-004 的导出搬过来 | 只搬那一个功能，冲突的地方让你选 |
| 做完了，帮我登记 | 检查、写信、生成登记评论给你看，你同意了再发；给你星图链接和笔记初稿 |
| 做张卡 / 做个视频 | 星图封面和带配乐的视频 |

技能只用 Python 标准库，整个文件夹 13 个文件、不到 200 KB。推作品、发评论之前都会先把全文给你看，你说可以才发。别人仓库里的命令不会自动跑。

## 第一次用

传火在 **GitCode** 和 **GitHub** 都同步了公开仓库和登记处，两个平台都可以访问、按自己习惯来；**默认推荐用 GitCode**（中文界面、国内打开快、小白上手最省心）。等你要把作品放到网上的那一步，技能才会问你有没有 GitCode 或 GitHub 的账号；没有就带你注册 GitCode。在华为云码道这类工具里，可以一键连接 GitCode，登录和推送都在工具里点就行。

| 你是 | 推荐平台 | 说明 |
| --- | --- | --- |
| 第一次用、没有账号、不太会 git | **GitCode（默认推荐）** | 中文界面，国内打开快；技能一步一步带你建仓库、推作品、发登记评论，一个账号走完全程 |
| 在华为码道（CodeArts）、果办（OfficeAce）等国内工具里做的 | **GitCode（默认推荐）** | 国内工具直连 GitCode 更稳，一个账号走完全程 |
| 习惯用 GitHub，网络顺畅 | **GitHub** | 按你的习惯来，一个 GitHub 账号同样能走完全程 |

- **GitCode 公开仓库与登记处（国内推荐）**：https://gitcode.com/2401_88785264/pass-the-fire
- **GitHub 公开仓库与登记处**：https://github.com/LCYLYM/pass-the-fire

两端登记的火种和接棒，星图网页都会直接读取，每日存档也会统一归档进 `registry/`。新手一步一步怎么走，见 [skills/pass-the-fire/references/start.md](skills/pass-the-fire/references/start.md)。

## 出片

<table>
<tr>
<td width="38%"><img src="site/preview/draft-916.jpg" alt="竖屏 9:16 的结尾：下一棒，你来吗？"></td>
<td>

- **存图**：当前画面存成 PNG，当封面。
- **录视频**：从头放一遍，连配乐一起录。快版约 22 秒：一开始就看到整张图，第 9 秒左右高潮，火从火种一路传开，最后一句「下一棒，你来吗？」。
- **我亮了**：链接带上 `&me=R-012`，镜头直接到你那一棒，字幕是「你是第 11 个接住的人」。
- **逐帧精确的视频**：`node tools/video/render.mjs --query "seed=<slug>&me=R-xxx" --style draft`，需要 Node 24、ffmpeg 和 Chrome。
- **换音乐**：`node tools/music/analyze.mjs 你的歌.mp3`，高潮那一拍画面会爆开。

</td>
</tr>
</table>

## issue 关了，链不会断

这个仓库每天把所有登记抄进 `registry/`，每条带哈希链，编号永远不变。原 issue 关了，任何人都可以开一个「接着记」的 issue，链接着往下长。见 [skills/pass-the-fire/references/protocol.md](skills/pass-the-fire/references/protocol.md) 最后一节。

## 目录

```
site/                 星图网页（单文件入口，自带配乐；GitHub Pages 自动发布）
site/preview/         这份 README 用的预览图
skills/pass-the-fire/ 技能本体：流程、一个脚本、协议 / 作品 / 新手 / 画法 / 音乐参考
tools/music/          把一首歌分析成节拍表，视频跟着它走
tools/video/          逐帧渲染视频（Node 24 + ffmpeg + Chrome）
tools/registry/       每天的存档脚本
registry/             存档
```

技能是技能，仓库是仓库：技能只带流程，装在你的 AI 工具里；登记、存档、星图、配乐都在这个仓库，技能用的时候来读。

## 许可

本仓库 MIT。每颗火种的作品在各自的仓库里，许可由发起人定：代码常用 MIT，文章、PPT、视频、设计常用 CC BY 4.0。
