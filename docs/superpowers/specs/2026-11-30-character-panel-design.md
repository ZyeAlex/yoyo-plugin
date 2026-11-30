# 单角色面板设计规格（v2 as-built）

日期：2026-11-30  
状态：**v2 已落地**（原 v1「5 装备槽 + 属性用 —」方案已废弃）  
速查专题：[../../14-character-panel.md](../../14-character-panel.md)

## 背景

Gate 采集角色配装：

- `characters[].item`：灵子（对象 / `null`）
- `characters[].equipment`：身上装备（0~6）
- 顶层 `items` / `equipment`：背包与全量装备

`~面板` 仅 UID 总览。需要 `~角色名面板` 展示立绘、战斗属性、灵子与六槽装备。

v1 试渲染后反馈：社区同人立绘与 UI 冲突、属性过少、装备区过糙。v2 对齐 miao / ZZZ 长卡信息密度，并落在本插件星临 `ap-*` 视觉语言上。

## 目标（v2）

1. `~角色名面板`（含 `@某人` 只读）渲染一张长竖卡。
2. 官方透明立绘 + 5 技能等级 + **10** 项核心属性（无数据填 `0` / `0.0%`）。
3. **灵子独立宽卡**（基础属性区间/插值 + 完整被动）。
4. **6 件装备 3×2 网格**（武器 / 上装 / 下装 / 耳环 / 戒指·Ⅰ / 戒指·Ⅱ）+ 套装 2pc/4pc。
5. 装备主属性按 Wiki CN3 品质×强化公式计算；双读兼容旧 `equipped` / `equip_slots`（灵子 ID 不进装备槽）。
6. 角色路由必须以 `game.getHeroId` 命中，避免劫持他服面板指令。

## 非目标（仍开放给后续）

- 真实 atk/def/暴击等全量抓包（待 Gate）
- 装备评分、词条权重、同角色多实例选择、指定 UID 切号
- 深色主题复刻 ZZZ；社区同人图作为立绘源

## 命令与数据流

| 命令 | 行为 |
|------|------|
| `~面板` / `~更新面板` | UID 总览（既有） |
| `~寒悠悠面板` | 单角色卡 |
| `@某人 寒悠悠面板` | 只读对方 |

```
消息 → resolveTargetQq → getActiveUid → loadUidData
     → normalizePanelHeroQuery → getHeroId（未命中则 return false）
     → buildCharacterPanel → render panel/character
```

缓存键：`{uid}/char/{heroId}`。

## 布局（v2）

1. **顶栏**：Logo +「角色面板」+ 昵称 / UID / 冒险等级 / 时间  
2. **Act1 破晓冰晶舞台**：左立绘+技能座；右铭牌+10 属性  
3. **Act2 灵子宽卡**  
4. **Act3 六槽矩阵（每行 3）+ 套装共鸣**  
5. **页脚**：插件版权

立绘固定 `tex_icon_hero_get_{id}.png`。属性取舍见专题 14 §3.2。强化公式见专题 14 §4。

## 模块

| 路径 | 职责 |
|------|------|
| `utils/panel/character-gear.js` | 双读、6 槽入座、套装、主/副属性 |
| `utils/panel/character-panel.js` | view 组装、路由护栏、10 属性、官方立绘 |
| `resources/panel/character.{html,css}` | v2 模板 |
| `api/wiki/normalize/{accessory,spirit}.js` | CN3 / Lv100 → YAML |
| `apps/account.js` | 命令注册 |

## 测试与验收

- 单测：`utils/panel/__tests__/character-*.test.mjs`、`character-panel-route.test.mjs`
- 验收：官方立绘、灵子不污染装备槽、3×2 网格、未知角色名不抢指令、清 panel 缓存后重渲

## 修订记录

| 日期 | 说明 |
|------|------|
| 2026-11-30 | v1 规格确认（5 槽、属性 `—`、不兼容旧字段） |
| 2026-11-30 | v2 as-built：10 属性、灵子宽卡、6 槽、CN3 公式、双读护栏；详见专题 14 |
