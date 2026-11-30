# 单角色面板（`~角色名面板`）as-built

> 规格演进：[2026-11-30-character-panel-design.md](./superpowers/specs/2026-11-30-character-panel-design.md)  
> 实现计划：[2026-11-30-character-panel.md](./superpowers/plans/2026-11-30-character-panel.md)  
> UI 通用约定：[05-render-ui-styles.md](./05-render-ui-styles.md) · 抽卡/星临视觉语言：`resources/gacha/index.css`  
> Wiki / YAML：[04-wiki-data-and-cache.md](./04-wiki-data-and-cache.md)

**状态**：2026-11-30 v2 已落地（立绘 + 10 属性 + 灵子宽卡 + 6 槽装备矩阵）。改面板前先读本文。

---

## 1. 范围与指令

| 指令 | 行为 |
|------|------|
| `~面板` / `~更新面板` | UID 总览名册（`panel/index`） |
| `~寒悠悠面板` / `~忒拉拉面板` | 单角色共振档案（`panel/character`） |
| `@某人 寒悠悠面板` | 同上，只读对方 active UID |

- 正则：`^#?(?!更新)(.{1,10}?)面板$`（`apps/account.js`）
- **路由护栏**：`normalizePanelHeroQuery` 去掉前缀后，必须 `game.getHeroId(name)` 命中才处理；未知名返回 `false`，避免劫持 miao / ZZZ 的 `#刻晴面板`
- 缓存：`cache: 'panel'`，键 `` `${uid}/char/${heroId}` ``；`~更新面板` / Gate collect 会 `clearPanelCache(uid)`

---

## 2. 数据契约（Gate → 面板）

### 2.1 目标结构（新 Gate）

| 字段 | 含义 |
|------|------|
| `characters[].item` | 灵子：单对象或 `null`（`item_id` 5 位） |
| `characters[].equipment` | 身上装备数组 0~6（`item_id` 7 位、`set_id`、`affix`、强化等级等） |
| 顶层 `items` | 灵子背包 |
| 顶层 `equipment` | 装备全量（可含 `equipped_on === instance_id`） |

### 2.2 双读兼容（仍要保留）

线上仍可能出现旧字段。`character-gear.js` 双读顺序：

1. 灵子：`item` → 旧 `equipped[0]`
2. 装备：`equipment[]` → 顶层 `equipment` 按 `equipped_on` → 旧 `equip_slots` + `itemsByIndex`
3. **护栏**：旧 `equip_slots` 里若解析出 5 位灵子 ID / `spirits` 命中，**不得**塞进装备 6 槽（会把「黯星花」误画成戒指）

后续优化抓包字段时，优先扩 `characters[].equipment` / `item.level`，不要删双读。

---

## 3. UI 结构（v2 长竖卡）

画板 **830px**，主题复用抽卡页 `ap-*`（破晓冰晶蔚蓝 + 忆痕金），模板自管背景（`utils/render.js` 白名单含 `panel/character`）。

```
{{extend layout}}（继承 common/layout.html，自动输出底部标准 .copyright）
┌─ ap-masthead（common/theme/logo_c.png + 角色面板胶囊 + 昵称/UID/Lv/时间）
└─ ap-overview-shell（与 ~面板 / ~抽卡记录 同源骨架）
    ├─ Act1  ap-hero-viewport.ap-cp-viewport（深邃苍穹视窗）
    │   ├ 左：官方竖版半身立绘 tex_icon_hero_l_{id}.png（518×615 无遮挡全高融底）
    │   └ 右：英文名/官名/星级/Lv + 芯片条 + 5 技能胶囊条 + 10 项属性磨砂舱
    └─ ap-overview-body.ap-cp-body（清透星晶画廊）
        ├ Act2  ap-cp-spirit-bar（灵子独立单层宽卡）
        └ Act3  ap-gallery-box（六槽装备 3×2 网格 + 套装共鸣条）
```

### 3.1 立绘与外框硬约束

- **必须 `{{extend layout}}`**：顶栏使用 `common/theme/logo_c.png` + `.ap-masthead` 原生类名，页脚交给 `layout.html` 的 `{{@sys.copyright}}`（禁止手写野生 `<footer>` 或不存在的 `UI/tex_logo.png` / `tex_bag_rarity_tips_bg_*.png`）。
- **立绘使用官方竖版半身像 `hero.headIcon`（`tex_icon_hero_l_{id}.png`，约 `518×615`）**：全角色 24/24 构图统一、头肩饱满居中，右侧与底侧用 `mask-image` 羽化融入深蓝星穹视窗；5 技能移至右侧身份下方，不遮挡左侧立绘主体。
- **禁止**用 `resources/img/hero/` 社区同人图覆盖；也避免把 `2600×1900` 横屏抽卡图 `tex_icon_hero_get_*` 硬塞进左窄列（会导致特殊构图如洛卿只剩腿或裁头）。

### 3.2 基础属性取舍（对照 biligame「洛卿」等角色页）

Wiki 角色属性表项很多；面板只留 **10 项核心**（5 行 × 2 列），官方图标入库跟踪于 `resources/panel/ui/tex_icon_status_*.png`：

| 项 | 图标 | 无数值时 |
|----|------|----------|
| 生命 / 攻击 / 防御 | `status_hp` / `atk` / `def` | `0` |
| 伤害增幅 | `status_zf` | `0.0%` |
| 暴击率 / 暴击伤害 | `status_bjl` / `bjsh` | `0.0%` |
| 超限强度 / 破韧值 | `status_jstk` / `star2` | `0` |
| 能量回复 / 治疗加成 | `status_nlhfzf` / `zhljc` | `0.0%` |

**刻意不展示**（后续若要加需重新取舍版面）：受治疗加成、伤害减免、双防固定/百分比穿透、超限会心等。

当前 Gate 多数只给 `hp`；其余一律填 `0` / `0.0%`，**不要**再写 `—`。

### 3.3 灵子宽卡

对齐 miao 星铁光锥 / ZZZ 音擎宽卡：

- 图标 + 星级 + 谐振阶 + `Lv`（有等级显示当前，否则 `Lv.1 ~ 100`）
- 最多 4 条属性胶囊（攻/生/防 + 专属属性；第 4 条 `isSpecial` 金色强调）
- **完整** `skillDesc`，不要截断到 30 字

数值来源：`spirit.yaml` 的 `attrs[].lv1` / `lv100`（或 `max`）。有 `level` 时线性插值到当前级。

### 3.4 六槽装备矩阵

Wiki 类型映射（`Template:装备图鉴/三测`）：

| type | 槽位标签 | 网格位置 |
|------|----------|----------|
| 1 | 武器 | (1,1) |
| 2 | 上装 | (1,2) |
| 3 | 下装 | (1,3) |
| 4 | 耳环 | (2,1) |
| 5 | 戒指·Ⅰ / 戒指·Ⅱ | (2,2) / (2,3) |

- CSS：`grid-template-columns: repeat(3, minmax(0, 1fr))`（每行 3 个 × 2 行）
- 套装同名可多件；`type===5` 按出现顺序填入戒指·Ⅰ、Ⅱ
- 卡片内容：稀有度顶条、`tex_bag_rarity_tips_bg_{rarityClass}.png` 框、强化角标、主属性高亮、副词条、空槽斜纹
- 套装汇总：`summarizeActiveSuits` → 2 件 / 4 件激活态

参考：[朝露之嬉](https://wiki.biligame.com/ap/朝露之嬉)、[青之生](https://wiki.biligame.com/ap/青之生)。

---

## 4. Wiki 强化公式（后续改数必读）

实现：`api/wiki/normalize/accessory.js`（复刻 biligame `Module:AccessoryCN3`）。

### 4.1 装备主属性

1. Wiki 给 `主属性i原值0` / `主属性i原值满级`（raw）与是否百分比  
2. 强化 `+0 … +maxEnhance(默认15)`：`raw(lv) = raw0 + (rawMax-raw0)*lv/maxEnhance`  
3. 品质系数：新手 +6000 / 进阶 +7000 / 精良 +8000 / 史诗 +9000 / 传奇 +10000（相对 10000）  
4. 职业适配：`adapted ? 11000 : 10000`  
5.  
   \[
   \mathrm{val}=\left\lfloor\frac{\mathrm{raw}(lv)\times(10000+qBonus)\times\mathrm{profBonus}}{10^{8}}\right\rfloor
   \]  
   百分比再 `floor(val/10)/10` → `"X.X%"`

面板侧：

- 有强化等级 → 显示当前精确值（如 `+148`、`+20.0%`）
- 无强化等级 → 显示区间 `+初始 ~ 满级`（如 `朝露之嬉` 防御 `+36 ~ 148`；`青之生` 双主属性充能/木伤）

YAML：`data/game/accessory.yaml`（约 143 件）。刷新：走 wiki normalize 流程，勿手改 raw。

### 4.2 灵子

模板字段：`基础生命/攻击/防御`、`属性`/`属性值`，以及 `100基础*` / `100属性值`。  
YAML：`data/game/spirit.yaml`（约 75 个）。有角色佩戴 `level` 时按 Lv.1→100 插值。

---

## 5. 模块地图

| 路径 | 职责 |
|------|------|
| `utils/panel/character-gear.js` | 灵子/6 槽装备 enrichment、双读、套装汇总 |
| `utils/panel/character-panel.js` | `buildCharacterPanel` / 路由护栏 / 10 项属性 / 官方立绘 |
| `resources/panel/character.html` + `character.css` | v2 长竖卡模板 |
| `apps/account.js` | `showCharacterPanel` |
| `api/wiki/normalize/accessory.js` / `spirit.js` | CN3 公式 → YAML |
| `utils/panel/__tests__/character-*.test.mjs` | 单测（改公式/槽位必跑） |

入口函数签名注意：`buildCharacterPanel(uidData, heroId, { heroMap, spirits, accessories })`（兼容 `heroes` 别名）。

---

## 6. 后续优化清单（有意未做）

按优先级建议，改前先更新本文与规格：

1. **真实战斗属性**：Gate 补齐 atk/def/暴击等后，替换 `0` 占位；可考虑 base+add 双行（对标 ZZZ）
2. **装备词条**：抓包 `affix` / 副词条结构化后填入 `subAttrs`；评分可对标 miao 圣遗物分
3. **灵子谐振 / 星脉**：`affix`、`rank` 视觉再强化
4. **同名多实例**：当前按 `characters[].id` 取第一个
5. **指定 UID / 序号**：目前只用 active UID
6. **旧 Gate**：用户需重新 `~导入数据` 才有完整 `item` + `equipment`；双读只是过渡

---

## 7. 验收自检

1. `node --test utils/panel/__tests__/*.test.mjs`  
2. 清 `data/cache/render/panel` 后重启 Yunzai  
3. `~忒拉拉面板`：官方透明立绘、10 属性、灵子宽卡、6 空/实槽（灵子不会出现在装备格）  
4. 满配角色：3×2 装备矩阵 + 套装 2pc/4pc 文案  
5. `#刻晴面板` 等他服指令不被本插件抢走  

改 CSS 时保持与 `gacha/index.css` 的 `ap-*` 变量一致；不要把角色面板做成深色 ZZZ 克隆，也不要退回「五条白杠空槽」旧版。
