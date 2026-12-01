# 单角色面板（`~角色名面板`）as-built

> 规格演进：[2026-11-30-character-panel-design.md](./superpowers/specs/2026-11-30-character-panel-design.md)  
> 实现计划：[2026-11-30-character-panel.md](./superpowers/plans/2026-11-30-character-panel.md)  
> UI 通用约定：[05-render-ui-styles.md](./05-render-ui-styles.md) · 抽卡/星临视觉语言：`resources/gacha/index.css`  
> Wiki / YAML：[04-wiki-data-and-cache.md](./04-wiki-data-and-cache.md)

**状态**：2026-12-01 已接入 760px 角色本色画报面板（官方立绘 + 10 属性 + 1 灵子与 5 装备六宫格）。改面板前先读本文。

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
| `characters[].equipment` | 身上装备数组通常 0~5，兼容旧采集数组（`item_id` 7 位、`set_id`、`affix`、强化等级等） |
| 顶层 `items` | 灵子背包 |
| 顶层 `equipment` | 装备全量（可含 `equipped_on === instance_id`） |

### 2.2 双读兼容（仍要保留）

线上仍可能出现旧字段。`character-gear.js` 双读顺序：

1. 灵子：`item` → 旧 `equipped[0]`
2. 装备：`equipment[]` → 顶层 `equipment` 按 `equipped_on` → 旧 `equip_slots` + `itemsByIndex`
3. **护栏**：旧 `equip_slots` 里若解析出 5 位灵子 ID / `spirits` 命中，**不得**塞进装备槽（会把「黯星花」误画成戒指）

后续优化抓包字段时，优先扩 `characters[].equipment` / `item.level`，不要删双读。

---

## 3. UI 结构（760px 角色本色画报）

`html` / `body` 画板均为 **760px**。继承 `common/layout.html`，保留标准页脚与官方 Logo；背景由角色半身像柔光、元素色和薄雾叠层组成，页面继续自管背景。

```
ap-editorial-panel
├ ap-ed-topbar：Logo、角色面板、昵称 / UID / 等级 / 时间
├ ap-ed-hero：官方半身立绘、角色身份、双元素、技能圆徽、10 项属性
├ ap-ed-section-bar：灵子 / 装备实装数量
├ ap-ed-hex-grid：3×2 六宫格（灵子首格 + 武器 / 上装 / 下装 / 耳环 / 戒指）
└ ap-ed-suits：套装数量与 2 / 4 件激活效果
```

### 3.1 官方立绘与身份信息

- 半身像优先 `hero.headIcon`，回退至公测头像、官方立绘和默认图。构建面板时将旧缓存的 `tex_hero_head_big_*` 替换为现行 `tex_icon_hero_l_*`；资源下载器同时收集现行半身像。
- 完整显示 `wiki.elements` 的双元素，并兼容历史 `elementsData` / `elementData`；星临者使用无属性文字和银蓝主题。
- 技能等级沿用 `characters[].skills` / `slots`；保留职业、武器、阵营、等级与星脉信息。正文不使用社区同人图替代官方立绘。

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

### 3.3 六宫格首格：灵子

- 首格展示浮雕图标、星级、谐振阶、等级、最多 4 项属性和完整 `skillDesc`；特殊属性以强调色区分。
- 有等级时线性插值到当前级，否则展示 Lv.1 ~ 100 的区间；缺失图标回退至卡面和默认图。
- 空灵子仍保留格位。数字强调前转义描述正文，避免原始文本被当作 HTML。

### 3.4 五个装备槽

| type | 槽位标签 | 六宫格位置（首格为灵子） |
|------|----------|------------------------|
| 1 | 武器 | (1,2) |
| 2 | 上装 | (1,3) |
| 3 | 下装 | (2,1) |
| 4 | 耳环 | (2,2) |
| 5 | 戒指 | (2,3) |

- `EQUIP_SLOTS_SPEC` 固定五槽；已知类型只能放入对应槽，重复的旧戒指数据不会占用武器等空槽，也不会重复计入套装数量。未知类型仍保留原位置 / 空位回退。
- 旧版六槽模板输入会隐藏空的「戒指·Ⅱ」；新构建器只输出五个装备格，配合灵子组成 `repeat(3, minmax(0, 1fr))` 两行布局。
- 卡片包含浮雕图标、稀有度、强化等级或区间、完整主 / 副属性与套装名；空槽保留待装配提示。
- `summarizeActiveSuits` 继续从实际放入的装备统计同名套装，展示 2 / 4 件激活态。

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
| `utils/panel/character-gear.js` | 灵子/5 槽装备 enrichment、双读、套装汇总 |
| `utils/panel/character-panel.js` | `buildCharacterPanel` / 路由护栏 / 10 项属性 / 官方立绘 |
| `resources/panel/character.html` + `character.css` | 760px 角色本色画报模板 |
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
3. `~忒拉拉面板`：760px 官方立绘、10 属性、1 灵子 + 5 空/实装备槽（灵子不会出现在装备格）
4. 满配角色：3×2 六宫格 + 双元素 + 套装 2pc/4pc 文案
5. `#刻晴面板` 等他服指令不被本插件抢走  

面板样式在 `character.css` 内覆盖共享的 `gacha/index.css` 基础样式；维护时同时核对 760px 画板、真实五槽、完整描述和缺图回退。图鉴页维持自己的 830px 画板。
