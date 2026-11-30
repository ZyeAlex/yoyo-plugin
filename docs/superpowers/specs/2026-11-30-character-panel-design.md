# 单角色面板（第一版）设计

日期：2026-11-30  
状态：已确认（待实现计划）

## 背景

Gate 采集已改为「灵子每角色最多 1 件、装备每角色最多 5 件」：

- `characters[].item`：对象或 `null`（灵子）
- `characters[].equipment`：数组 0~5（身上装备）
- 顶层 `items`：灵子背包
- 顶层 `equipment`：装备全量（含 `equipped_on`、词条等）

现有 `~面板` 是 **UID 总览名册**，不是单角色详情。需要新增 `~寒悠悠面板` 一类命令，展示指定角色的等级、灵子与身上装备。

线上旧 UID JSON（`equipped` / `equip_slots`）已清空；实现 **不兼容旧字段**，只消费新结构。

## 目标

1. `~角色名面板` 渲染一张信息卡：角色信息 + 灵子 1 槽 + 装备 5 槽。
2. 支持 `@某人 角色名面板` 只读查看对方 active UID。
3. 攻防等 data 没有的属性先占位为 `—`；不展示词条 / 技能。
4. 名称、星级、图标一律用 `item_id` 查 wiki（`spirit.yaml` / `accessory.yaml`）；内联字段有则优先。

## 非目标（v1）

- 兼容 `equipped` / `equip_slots`
- 展示 `affix`、技能 `slots`、真实攻击/防御
- 指定 UID / 序号切号、同角色多实例选择
- 修改 gate 采集协议（假定上传已是新结构）

## 命令与数据流

### 命令

| 命令 | 行为 |
|------|------|
| `~面板` / `~更新面板` | 保持现有 UID 总览 |
| `~寒悠悠面板` | 单角色信息卡（新增） |
| `@某人 寒悠悠面板` | 同上，只读对方 |

正则：`^#?(?!更新)(.{1,10}?)面板$`，避开裸 `面板` / `更新面板`。  
目标 QQ：复用 `resolveTargetQq`。  
角色匹配：`game.getHeroId(名)` → 在 active UID 的 `characters[]` 按 `id` 查找。

### 数据流

```
消息 → resolveTargetQq → user.getActiveUid
     → loadUidData
     → getHeroId → 命中 characters[]
     → buildCharacterPanel（wiki enrichment）
     → render panel/character（cache: panel）
```

缓存键：`{uid}/char/{heroId}`。  
`~更新面板` 与 gate collect 继续 `clearPanelCache(uid)`，会清掉该 UID 下总览与单角色页。

## 信息卡布局

沿用现有星临者 / 抽卡页视觉语言，单张竖卡：

1. **顶栏**：logo + 昵称 / UID  
2. **角色区**：头像、官名、Lv、元素/职业、星级  
3. **灵子区**：1 槽；`item == null` 为空槽  
4. **装备区**：固定 5 槽；按 `equipment[]` 顺序填充，不足补空  
5. **属性区**：HP 用角色 `hp`；攻击 / 防御等显示 `—`

不画词条、不画技能。

## 模块拆分

| 路径 | 职责 |
|------|------|
| `utils/panel/character-gear.js` | 读取 `item` + `equipment`，按 id 补全灵子/装备展示字段 |
| `utils/panel/character-panel.js` | `buildCharacterPanel(...)` → 模板 view |
| `resources/panel/character.html` + `character.css` | 信息卡模板 |
| `apps/account.js` | 注册 `~名面板` 规则与处理函数 |
| `utils/panel/uid-panel.js` + 测试 | 去掉旧字段；总览若展示灵子只读 `item` |
| `utils/render.js` | `panel/character` 加入自管背景名单 |

### Wiki 解析约定

- 灵子：`game.spirits[String(item_id)]`（或等价按 id 取）
- 装备：在 `game.accessories` 中按 `id === String(item_id)` 查找（面板侧直接按 id，不依赖按名的 `getAccessory`）
- 展示字段优先级：内联 `name` / `stars` / `level` → wiki 同名字段 → 名称最终回退 `String(item_id)`
- 图标：优先 wiki `image`（灵子亦可用既有 portrait 解析习惯），走 `resources/UI/`；缺失可空
- wiki 整条缺失：槽位仍渲染，名称回退 id，图标空

## 错误处理

| 情况 | 行为 |
|------|------|
| 自己无绑定 / 无游戏数据 | 短文本，引导 `~导入数据` |
| `@某人` 对方无数据 | 「对方还没有账号数据哦~」 |
| 名字解析不出英雄 | 「没有找到角色「X」」 |
| 有数据但未拥有该角色 | 自己：「当前 UID 还没有「X」」；`@` 对方：「对方还没有「X」」 |

以上均不渲染图片。

## 测试

- `character-gear`：新结构解析；`item: null`；装备 0/3/5 件补齐到 5 槽  
- `character-panel`：按 heroId 命中；昵称/UID/Lv/HP；灵子与装备 enrichment 字段齐全  
- `uid-panel`：夹具改为 `item`；删除 `equipped` / `equip_slots` 用例  
- 命令与 `@`：复用现有模式；可不做 e2e

## 验收

1. 新结构重采后，`~寒悠悠面板` 出信息卡（灵子 + 装备槽）  
2. `@某人 寒悠悠面板` 只读对方  
3. `~面板` 总览仍可用；`~更新面板` 清缓存含单角色页  

## 已执行的环境准备

- 已删除 `/opt/yunzai/data/yoyo-plugin/data/uid/*` 下旧采集数据  
- 已清空 `data/cache/render/panel`  
- QQ↔UID 绑定保留，需用户重新采集后写入新结构  
