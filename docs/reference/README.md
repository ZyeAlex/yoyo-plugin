# 角色详情样式参考快照

本目录保存 2026-12-01 经明确请求改版并完成渲染验证的角色详情 HTML / CSS 副本，用于恢复同一套版式。

| 文件 | 对应生产路径 | 行数 | MD5 |
|------|--------------|------|-----|
| `hero-atlas.html` | `resources/hero/atlas.html` | 243 | `39dfa604fb71250eccf0cc94df38072f` |
| `hero-atlas.css` | `resources/hero/atlas.css` | 793 | `b9c8da21e8b4366cf6bafcab122170c1` |

恢复时同时复制两份文件：

```shell
cp docs/reference/hero-atlas.html resources/hero/atlas.html
cp docs/reference/hero-atlas.css resources/hero/atlas.css
md5sum resources/hero/atlas.css resources/hero/atlas.html
```

同时核对 `resources/hero/hero-skill.html` 、`hero-talent.html` 与 `hero-grade.html` 的子模板类名，并刷新角色图鉴缓存。Git 恢复应选择包含此次改版的已知提交。

只有用户明确要求修改角色详情样式且渲染验收通过后，才更新本目录副本与校验值。布局和维护约束见 [样式说明](../05-render-ui-styles.md) 第 2 节。
