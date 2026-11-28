---
name: 接着记一条链
about: 原来的 issue 关了或者不方便再用，你来当记录者，链接着往下长
title: "接着记：项目名"
---
/seed
```json
{
  "version": 1,
  "title": "接着记",
  "continues": { "head": "存档里最后一条记录的 hash" }
}
```

<!--
记录者不算一棒，只是换一个地方接着收登记。
head 在 registry/seeds/<slug>.json 的 "head" 字段里，复制过来。对不上的不会被收。
之后的 /relay 评论发在这个 issue 下面，编号接着原来的往下数。
-->
