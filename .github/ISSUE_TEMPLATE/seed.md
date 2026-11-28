---
name: 放一颗火种
about: 把你的项目登记成一颗火种。别人接着做，就在这个 issue 下面评论 /relay
title: "火种：项目名"
---
/seed
```json
{
  "version": 1,
  "slug": "cat-ledger",
  "name": "猫猫记账本",
  "title": "给两只猫记账的网页",
  "by": "小周",
  "quote": "导出卡住了，我不想再熬了。",
  "source": { "repo_url": "https://github.com/你/你的仓库", "commit": "提交号前七位" },
  "letter": {
    "at": "走到哪了",
    "pit": "别踩的坑",
    "next": "剩下的，交给下一个人"
  },
  "wishes": ["还想要的一件事"]
}
```

<!--
上面那段会被原样当成数据读，第一行必须是 /seed。用 pass-the-fire 技能生成最省事：
  说「把这个项目放成火种」，它会替你填好。
slug：英文小写和短横线，存档文件名用它；name：画面上的名字，16 字以内。
接棒的人在下面评论：
/relay
```json
{ "base": "R-001", "title": "这一棒做了什么", "source": { "repo_url": "…", "commit": "…" } }
```
-->
