# 队伍伤害（Damage Lab 接入）设计规格

日期：2026-12-04  
状态：**已确认，待实现**  
上游参考：[promilia.wiki/damage](https://promilia.wiki/damage)（Damage Lab，前端公式 `3217420-ref-v1`）  
相关专题：[../../14-character-panel.md](../../14-character-panel.md)、[../../13-gacha-record.md](../../13-gacha-record.md)

## 背景

角色面板（`~角色名面板`）已落地，但 Gate 采集仍以基础快照为主：战斗属性除 `hp` 外多缺失，面板现填 `0` / `0.0%`。  
星原档案室 Damage Lab 已在浏览器端实现国服公测包 `3217420` 的盾前参考复算（无独立算伤 API，逻辑在 `/_next/static/chunks/app/damage/page-*.js`）。

产品意向：提供 `~队伍伤害`，读取账号 UID 下角色面板数据并出图。第一期**先接通链路与公式引擎**，正确性不阻塞；真实属性到位后只替换对接层。

## 目标（第一期）

1. 移植档案室核心乘区为本地引擎，版本标签与对方对齐：`3217420-ref-v1`（仅盾前估算）。
2. 命令 `~队伍伤害 角色…`（最多 3 人）读取当前（或 `@某人`）UID 角色数据，走**默认短循环模板**汇总期望 / 暴击 / 不暴击。
3. 输出 **图片卡**（沿用 `ap-*` / panel 视觉语言）。
4. 集中 **对接标记**（`TODO(gate-stats)` 等），Gate 补采后只改 adapter / 循环表，不重写公式壳。
5. 详细文档：公式乘区、数据契约、与档案室差异、后续替换清单。

## 非目标（第一期明确不做）

- 与档案室像素级一致或线上实测门控闭合
- 完整增益面板、自定义出手序、印记编排 UI
- 数值护盾吸收、抗暴 / 暴伤减免、正克制附加、单叶独立穿透等对方「尚未接入」项
- 等待 Gate 真实 atk/crit/超限齐全后再上线指令（本规格要求**先接面板，可出 0 攻击结果**）
- 深链对方站点代替本地计算

## 已锁定决策

| 项 | 选择 |
|----|------|
| 阶段策略 | A：引擎 + 文档 + 对接标记；真实数据后替换 adapter |
| 指令数据源 | **直接读面板 / UID 快照**（对错先不管） |
| 输出 | **图片卡**（先文字列为非本期） |
| 伤害内容 | **短循环模板**（每角色默认序列，非单段、非完整 Lab） |

## 命令与数据流

| 命令 | 行为 |
|------|------|
| `~队伍伤害 寒悠悠` | 单人默认循环 |
| `~队伍伤害 寒悠悠 洛卿 xxx` | 最多 3 人；顺序即出图顺序 |
| `@某人 ~队伍伤害 …` | 只读对方 active UID（与面板一致） |

未携带角色名：回复用法提示（不抢其它指令）。  
角色名须 `game.getHeroId` 命中；未拥有该角色时**硬失败**并提示「账号下无此角色」（不静默跳过）。超过 3 个名字：**报错**提示最多 3 人（不截断）。

```
消息 → resolveTargetQq → getActiveUid → loadUidData
     → parseHeroNames (1..3, getHeroId)
     → findOwnedCharacter each
     → adapterPanel.toCombatMember (TODO 对接点)
     → loadRotation(heroId) + formula.evaluateTeam
     → buildTeamDamageView → render panel/team-damage
```

缓存：建议 `cache: 'panel'`，键 `` `${uid}/team-dmg/${heroIds.join('-')}` ``；`~更新面板` / Gate collect 已有 `clearPanelCache(uid)` 时一并失效。

## 模块地图

| 路径 | 职责 |
|------|------|
| `utils/damage/formula.js` | 单 hit / 单 action / 队伍汇总；常数 `MV=100`、`pO=4000`；防御 `K=500+5*atkLv` |
| `utils/damage/types.js` | `CombatStats`、`ActionHit`、`EvalResult` 等纯类型/JSDoc |
| `utils/damage/adapter-panel.js` | **UID 角色 → CombatStats**；缺字段填 0 / 默认；`TODO(gate-stats)` |
| `utils/damage/rotations.js` | 读 `data/damage/rotations.yaml`，解析默认短循环 |
| `data/damage/rotations.yaml` | 每 `heroId` 一条默认 actions（倍率来源标注） |
| `utils/damage/team-damage-view.js` | 图片卡 view 组装 |
| `resources/panel/team-damage.{html,css}` | 图片模板 |
| `apps/damage.js` | 命令注册（独立 app，避免继续膨胀 `account.js`） |
| `docs/15-team-damage.md` | 专题速查（公式、契约、对接清单） |
| `utils/damage/__tests__/*.test.mjs` | 乘区对拍 + adapter 缺字段行为 |

### 对接标记约定

代码与文档统一使用：

| 标记 | 含义 |
|------|------|
| `TODO(gate-stats)` | 等待 Gate 写入真实 atk/crit/超限/定弦/装备强化等 |
| `TODO(rotation)` | 循环与技能段待按档案室/实测修订 |
| `TODO(buffs)` | 增益 / 印记 / 继承未接入 |
| `TODO(enemy)` | 敌方模板精细化（现用默认目标） |
| `TODO(ui-detail)` | 乘区明细展开图 |

后续替换入口优先：`adapter-panel.js` → `rotations.yaml` → buff 模块（新建）→ 渲染明细。

## 数据契约

### `CombatStats`（引擎输入，稳定）

引擎**只认**本结构，不直接读 Gate JSON：

| 字段 | 含义 | 第一期来源 |
|------|------|------------|
| `heroId` / `name` / `level` | 身份 | UID + Wiki |
| `atk` | 计算用攻击（比率用 0~1 小数） | `character.atk` / `stats.atk` 等；缺省或无法解析 → **0** |
| `critRate` / `critDamage` | 暴击率 / 暴击伤害（小数，如 `0.05` / `1.5`） | adapter 区分：**字段缺失** → 游戏基础 `0.05` / `1.5`；**显式 0** → 跟 0 |
| `overload` | 超限强度 | 缺则 0 |
| `penetration` / `flatPenetration` | 防穿 | 缺则 0 |
| `dmgBonus` / `elementBonus` | 通用 / 属性增伤 | 缺则 0 |
| `overloadCrit` | 超限会心 | 缺则 0 |
| `skillLevels` | 来自 `slots` | 有则用 |
| `constellation` | 定弦 | 缺则 0 |
| `flags.dataQuality` | `stub` \| `partial` \| `ready` | adapter 标注，图上角标 |

### 默认敌方（第一期写死）

`DEFAULT_TARGET`（与档案室页初始值对齐，便于联调）：

| 字段 | 值 |
|------|-----|
| `level` | `1` |
| `defense` | `505` |
| `elementResistance` / `resistance` | `0` |
| `broken` | `true` |
| `breakBonus` | `1.5`（221=5000） |
| `suppression` | `true` |
| `pursuitStacks` | `0` |
| `advantage` | `0`（无克制） |

`TODO(enemy)`：后续按 Boss 模板 / 关卡切换。

### 短循环模板

`data/damage/rotations.yaml` 示例形态：

```yaml
version: 1
formula: 3217420-ref-v1
heroes:
  "101003":
    label: 寒悠悠默认短循环
    actions:
      - { skill: normal, ratioPct: 760, hits: 1, type: normal, element: 火, note: "TODO(rotation) 正文合计占位" }
```

无独立条目的角色：回退「单一占位段」（如 100% 攻击 ×1），并在图上标 `TODO(rotation)`。

倍率优先顺序（第一期）：YAML 写死 → 可选后续从 `hero.yaml` `attrLevels` / promilia detail 生成（标 `TODO(rotation)`）。

## 公式范围（必须实现 / 可延后）

### 必须（对拍档案室核心）

- 基础伤害 ≈ 引用属性 × 段倍率（按 hits 拆分后逐段乘区，末段 round 策略与对方一致或文档说明差异）
- 防御：`K/(K+有效防御)`，`K = 500 + 5 * 攻击方等级`
- 属性增伤、通用增伤、属性克制（±25% 档）、等级压制 `0.96^max(0, 敌Lv-我Lv)`
- 常规强度 `F_N = 1 + M/4000`；超限 `F_X = max(1 + M/100, 1)`
- 破韧乘区（已破 + 模板 1.50）；超限不受趁胜追击
- 暴击：常规命中乘 `critDamage`；超限会心第一期固定 **×2**（对齐档案室 chunk 默认），`TODO(gate-stats)` 再接面板超限暴伤
- 逐 hit 乘区后按对方银行家舍入（`.5` 看奇偶）再汇总；专题 15 附对拍样例
- 输出：`normal` / `critical` / `expected`

### 延后（标记 TODO，不阻塞上线）

- 印记常驻与消耗超限 / 光真伤
- 角色技能解析出的可开关 buff、贡献分析
- Boss 名单与无架势条阻断
- 定弦改倍率分支

## 图片卡布局（简版）

1. 顶栏：Logo +「队伍伤害」+ 昵称 / UID / 时间  
2. 角标：`3217420-ref-v1 · 盾前` + `dataQuality`（stub 时醒目「联调占位」）  
3. 队员行：头像、名、等级、该循环期望伤害  
4. 总计：期望 / 暴击 / 不暴击  
5. 脚注：一行说明「属性未齐时结果仅供联调；公式参考星原档案室」  
6. 页脚：插件版权  

不做第一期：每段乘区表、增益贡献条（`TODO(ui-detail)`）。

## 测试与验收

- 单测：给定 stats + target，期望伤害与手算 / 档案室同设定样例误差在约定范围内（整数 round）  
- adapter：无 atk 时 `dataQuality=stub` 且引擎不抛错  
- 路由：未知角色名不劫持；超过 3 人报错；未拥有角色硬失败  
- 人工：发 `~队伍伤害 寒悠悠` 能出图（即使伤害为 0 / stub 角标）

## 文档交付

| 文档 | 内容 |
|------|------|
| 本规格 | 范围与模块 |
| `docs/15-team-damage.md` | 乘区公式、DEFAULT_TARGET、契约、对接清单、与档案室差异 |
| `docs/README.md` | 索引追加专题 15 |

## 修订记录

| 日期 | 说明 |
|------|------|
| 2026-12-04 | 初稿确认：方案 1；读面板；图片卡；短循环；对接标记 |
| 2026-12-04 | 自检收紧：DEFAULT_TARGET、暴击 missing/0、超 3 人报错、`apps/damage.js`、超限会心 ×2 |
