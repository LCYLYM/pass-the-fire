# 传火 pass-the-fire

一个小作品做到一半，放在那里；陌生人一棒一棒把它接下去、改出去。每接一棒，星图上亮一颗。

聚是一团火，散作满天星。

- 星图：https://github.syal.site/
- 登记处：就是这个仓库的 [issues](https://github.com/LCYLYM/pass-the-fire/issues)

## 装技能

把 `skills/pass-the-fire/` 放进你的 AI 编程工具的技能目录（Claude Code 是 `~/.claude/skills/`，其它工具按各自的说明）。然后对它说：

| 你说 | 它做 |
| --- | --- |
| 存个档 / 放火种 | 看你的代码和改动，写一封信放在 `.relay/letter.md`，帮你把项目整理到别人能接的程度 |
| 接 猫猫记账本 R-001 | 找到那一棒的代码和信，读给你听，问你从哪件开始 |
| 把 R-004 的导出搬过来 | 只搬那一个功能，冲突的地方让你选 |
| 做完了，帮我登记 | 检查、写信、生成登记评论给你看，你同意了再发；给你星图链接和笔记初稿 |
| 做张卡 / 做个视频 | 星图封面和带配乐的视频 |

技能只用 Python 标准库。发评论、推代码之前都会先问你。

## 放一颗火种

[开一个 issue](https://github.com/LCYLYM/pass-the-fire/issues/new?template=seed.md)，或者让技能替你写好正文。别人接着做，就在那个 issue 下评论 `/relay`。格式见 [skills/pass-the-fire/references/protocol.md](skills/pass-the-fire/references/protocol.md)。

我们自己的这个仓库也是一颗火种。

## issue 关了，链不会断

这个仓库每天把所有登记抄进 `registry/`，每条带哈希链，编号永远不变。原 issue 关了，任何人都可以开一个「接着记」的 issue，链接着往下长。见 [skills/pass-the-fire/references/protocol.md](skills/pass-the-fire/references/protocol.md) 最后一节。

## 目录

```
site/                 星图网页（单文件入口，自带配乐；GitHub Pages 自动发布）
skills/pass-the-fire/ 技能本体与协议、画法、音乐参考
tools/music/          把一首歌分析成节拍表，视频跟着它走
tools/video/          逐帧渲染视频（Node 24 + ffmpeg + Chrome）
tools/registry/       每天的存档脚本
registry/             存档
```

## 换画法、换音乐

- 三种画法：灯阵、工业、手稿。网址加 `?style=industrial` 或 `?style=draft`。加新画法见 [skills/pass-the-fire/references/styles.md](skills/pass-the-fire/references/styles.md)。
- 换音乐：`node tools/music/analyze.mjs 你的歌.mp3`，高潮那一拍画面会爆开。见 [skills/pass-the-fire/references/music.md](skills/pass-the-fire/references/music.md)。

## 许可

MIT。每颗火种的代码在各自的仓库里，许可由发起人定。
