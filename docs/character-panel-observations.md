# 采集面板数据接入

配合 yoyo-gate 的 `codex/hero-panel-attributes` 分支，继续接收 `yoyo-data / schema_version=2`，不改上传端点或图片布局。

- `characters[].stats`（或同名顶层兼容字段）使用十项属性；比例单位是百分点，5表示5%。
- `stats_observation.status=observed` 才使用新观测数值；缺失或部分观测显示 `—`，真实0仍显示0。旧数据仍可显示已有属性，不为不存在的数值补0。
- `main_attrs` 和有属性ID的 `sub_attrs` 优先于静态Wiki插值，每项用 `display/value/is_percent` 保留单位。未观测新字段时仍走既有Wiki路径。
- 灵子 `refine` 是谐振阶数，`rank` 不是该值；已有 `enrichSpirit` 能读取 `refine`。
- `hero.cons` / `hero.rank` 来自 `hero_grade` 或 `cons`（定弦），临阶另外保存在 `hero.ascension`。
- `hero.favorability={level, exp, fightExp}` 分别来自采集的好感等级、好感经验和战斗好感经验。`0` 与 `null` 不混用。

本次仅增加上述数据和适配，不在图片上安排好感度/定弦的新展示位置。

验证：`node --test utils/panel/__tests__/*.test.mjs`。另用两份本机实录经新gate导出后调用真实 `buildCharacterPanel` 检查全部十项属性、好感/定弦、强化等级和观测主属性；个人导出和抓包不进仓库。现场游戏界面对照仍需实测，条件战斗增益不当作常驻角色面板。
