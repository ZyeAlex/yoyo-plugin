# 图鉴 / 签到渲染 UI 样式（已定稿）

> 专题 05：角色图鉴、奇波图鉴、签到页 HTML/CSS 布局约定与维护禁忌。  
> 上级索引：[docs/README.md](./README.md)  
> 数据与缓存：[04-wiki-data-and-cache.md](./04-wiki-data-and-cache.md)  
> 单角色面板 v2（星临 `ap-*` 长竖卡，勿与图鉴头部样式混改）：[14-character-panel.md](./14-character-panel.md)

**状态**：角色详情、奇波详情与列表于 2026-11-30 按用户明确要求改版；改样式前必读本文，避免 HTML/CSS 与参考快照不同步。

---

## 1. 通用约定

| 项 | 约定 |
|----|------|
| 主题变量 | `--yo-bg`、`--yo-surface-glass`、`--yo-border`、`--yo-shadow` 等见 [`resources/common/index.css`](../resources/common/index.css) |
| 图鉴头 flex | [`.yo-atlas-head`](../resources/common/list.css)：`display:flex`，左立绘 + 右信息 |
| 玻璃卡片 | `.pet-box`、`.sign-history-box.main`：`var(--yo-surface-glass)` + 圆角 + 边框 + 阴影 |
| 布局背景 | [`layout.html`](../resources/common/layout.html) 仅当 `bgImg` 非空时渲染 `.background` |
| 签到无背景图 | [`render.js`](../utils/render.js)：`p === 'sign/index'` → `bgImg = ''`；页面用 `html { background: var(--yo-bg) }` |

---

## 2. 角色图鉴 [`hero/atlas.html` + `atlas.css`]

> **🔒 已定稿锁定（2026-12-01 版）**
> **AI / 开发者：除非用户明确要求改角色图鉴头部样式，否则禁止修改 `resources/hero/atlas.html` 与 `resources/hero/atlas.css`。**  
> 修其他页面（图片列表、装备、灵子等）时**不得**顺带 `Write` / 整文件覆盖这两个文件。  
> 曾三次因 HTML/CSS 不同步或误覆盖导致右侧上半部崩坏（最近一次：`43f77fc` 灵子提交回退 CSS 至 247 行旧版）。

### 2.1 角色立绘与身份档案

- `.ap-hero-dossier` 为左右双栏档案舱：左侧 `.ap-hd-portrait-col` 宽 340px，立绘内框绝对定位、不参与增高；右侧 `.ap-hd-info-col` 可随信息扩展。
- `.ap-hd-portrait-inner` 使用天体星环、顶部溢出与右侧渐隐；肖像依次回退到公测头像、`headIcon` 与默认图，并在回退时居中构图。缺失阵营水印隐藏。
- `.ap-hd-identity` 展示英文名、角色名、星级、完整双元素与职业徽章；长英文名允许换行。星临者使用无属性徽章与银蓝主题，无阵营显示自由旅人，带问号的生日显示未公开。
- `.ap-hd-meta-grid` 为两列六项档案，长字段使用省略号；短台词位于 `.ap-hd-quote`。
- 长传记仍由 `intro && showIntro` 控制，单独放在“星临者小传”面板。

### 2.2 技能、星赐、语音与别名

- 沿用 `type` 选择内容；`.ap-skills-section` 展示全部传入技能，包含主动作与固有天赋。
- `hero-skill.html` 保留富文本与 `special`，为【普攻】等机制标记添加样式，并以深色底座展示白色技能线稿；依据技能标记、图标及顺序识别类型，展示实际属性表等级（含 Lv.12）或固有天赋 MAX。
- `.ap-talents-wrap` 按罗马数字星赐等级排列，每阶按 3 / 4 / 5 列等高显示全部节点；子项使用 `hero-talent.html`，保留完整描述与数值强调。图标依次尝试原始名称、规范化名称和默认图。
- 语音支持 `voices` 及旧版战斗 / 探索语音，别名和无别名提示保留。
- `hero-grade.html` 同步为定弦卡片，并兼容传入 `grades` 的模板上下文；当前 Wiki 归一化与命令路由尚未提供独立定弦数据 / 查询，不能据此宣称新增了定弦指令。
- 修改 `atlas.html`、`atlas.css` 或技能 / 星赐子模板时，应核对对应类名与内容区，避免只更新一半。

### 2.3 当前参考快照

2026-12-01 的明确改版请求替代了旧的 131 / 348 行版式限制。当前恢复基准为：

| 文件 | 行数 | MD5 |
|------|------|-----|
| `hero-atlas.html` | 243 | `39dfa604fb71250eccf0cc94df38072f` |
| `hero-atlas.css` | 793 | `b9c8da21e8b4366cf6bafcab122170c1` |

### 2.4 恢复与更新约束

- 参考副本：`docs/reference/hero-atlas.html` / `hero-atlas.css`；说明见 `docs/reference/README.md`。
- 恢复时同时恢复 HTML 和 CSS，并核对 `hero-skill.html`、`hero-talent.html` 的类名；无需回退其他页面。
- 仅在用户明确要求修改角色详情样式且渲染验收通过后，才同步参考副本与上表校验值。
- 页面有 atlas 磁盘缓存，发布新版后需刷新角色图鉴数据或清理 `data/cache/render/atlas/hero/`。

---

### 2.5 全部角色列表（星临伙伴名册）

- `resources/hero/list.html` 与 `list.css` 使用 830px 画板、六列角色卡片，将传入的全部角色按五星 / 四星分组展示，并给出各组与总收录数量。
- 卡片展示半身肖像、双元素徽章、职业徽记与阵营名称；头像按 `avatarIcon`（或公测默认命名）→ `headIcon` → 默认图回退，阵营装饰缺失时隐藏。
- 沿用 `apps/atlas.js` 传入的 `heros` 与已有排序，不读取账号持有角色数据，也不修改单角色详情页。
- 图鉴列表缓存路径为 `data/cache/render/atlas/hero/list.jpg`；部署后刷新角色图鉴数据或清理该列表缓存再重新查看。
- 验收覆盖全量角色、仅五星、仅四星、空列表、旧星级字段、缺失头像 / 元数据及长名称。

---

### 2.6 角色图片画廊

- `resources/hero/imgs.html` / `imgs.css` 使用 830px 画板、四列 3:4 图片卡、顺序编号和收录数量，沿用 `apps/img.js` 提供的 `heroImgs`。
- 保留获取单图、上传投稿和删除图片的现有指令提示；缺图时使用默认图，不改变图片来源和权限逻辑。

---

## 3. 奇波图鉴 [`pet/atlas.html` + `atlas.css`]

### 3.1 生态档案与特性

- `.ap-pet-showcase` 使用左侧卡牌舞台与右侧生态档案：显示编号、名称、元素、战斗职能、种族、阶段、身高和体型。
- 有卡牌立绘时使用 `pet-illustration.html` 的 3D 叠层；缺失资源逐级回退 / 隐藏，普通头像使用默认图兜底。
- `.ap-pet-utility` 展示家园工种和掉落；`.ap-traits-panel` 展示每项特性的名称和完整描述，缺少描述时显示提示。

### 3.2 技能与进化谱系

- `pet-skill.html` 分别标注固有特技、主动战技、星结合击；沿用 `enrichPetAtlasSkills`，只展示最高等级描述和 Wiki 颜色。
- `.ap-evo-track` 保留传入的进化顺序与等级要求，以 ID 高亮当前形态；缺失进化数据时隐藏该面板。
- 模板中的工种拆分和 ID 比较避免依赖未注入的全局构造函数。

### 3.3 奇波列表与职能图标

- `pet/list.html` / `list.css` 使用阶段计数、超限 / 完全体精选和全量图鉴列表；精选是重复展示的摘要，全量区保留 `getPublicPets()` 传入的全部奇波与编号顺序。
- 列表仍遵从调用方对剧情特殊奇波的过滤，不改变数据查询规则。
- `lookupKiboTag` 兼容输出 / 独猎、击破 / 侵扰、守护、恢复与辅助。模板同时兼容旧缓存的职能图标；缺图时隐藏图标并保留文字。
- `utils/UI.js` 将五种战斗职能图标加入下载队列，避免列表图例依赖当前数据是否正好包含对应职能。下载器允许 Wiki 星赐文件名中的空格、保留原始大小写，并额外收集现行 `tex_icon_hero_l_*` 半身像，以兼容旧缓存中失效的 `tex_hero_head_big_*`。
- 发布后刷新奇波图鉴数据与 UI 资源，或清理 `data/cache/render/atlas/pet/` 后重新查看。

---

## 4. 签到页 [`sign/index.html` + `index.css`]

| 区域 | 约定 |
|------|------|
| 背景 | 无随机奇波底图；纯色 `--yo-bg` |
| `.sign-img` | 宽 830px，`min-height: 830px`，`max-height: 1500px`（**可变**，禁止锁死 830×830） |
| 用户头像 | `.sign-user-row` flex；`.sign-user-img` 固定 **56×56** 圆形，`object-fit: cover` |
| 头像禁忌 | **禁止** `transform: translate(0, 12px)`（inline/行高裁切，只露顶部） |
| 头像与立绘 | **无关**；修头像时不要改 `.sign-img` 高度逻辑 |
| 历史统计 | `.main.sign-history-box` 玻璃卡片保留（用户要求保留框、只去页面背景图） |

结构：立绘 → `.sign-body`（签到信息 + `.sign-text`）→ `.sign-history-box`。

---

## 5. 渲染缓存与样式生效

| 页面 | atlas 磁盘缓存 | 样式更新后 |
|------|----------------|------------|
| `#xxx图鉴` | 是（`cache: 'atlas'`） | `#更新图鉴数据` 或删 `data/cache/render/atlas/` |
| 签到 | **否** | 重发签到即可 |

改 HTML/CSS 后若仍见旧图，先怀疑缓存，而非数据 yaml。

---

## 6. 维护禁忌（曾导致样式「丢失」三次）

0. **`resources/hero/atlas.html` / `atlas.css` 为锁定文件** — 非用户明确要求不得改；其他任务禁止 touch（见 §2.4 快照还原）
1. **不要**对 CSS 使用 `git checkout` 除非用户明确要求（会丢掉未 commit 的会话改动）
2. **不要**用 `Write` 整文件覆盖与当前任务无关的 CSS（易写入旧版片段）
3. **改 CSS 前必须先 Read 当前文件**，优先 `StrReplace` 局部修改
4. **HTML 已换新结构时**，禁止写回只匹配旧 HTML 的选择器
5. 样式里程碑完成后 **建议 commit**，避免仅存在于工作区

---

## 7. 相关文件速查

```
docs/reference/hero-atlas.html   # 角色图鉴 HTML 定稿快照（只读参考）
docs/reference/hero-atlas.css    # 角色图鉴 CSS 定稿快照（只读参考）
resources/hero/atlas.html
resources/hero/atlas.css
resources/pet/atlas.html
resources/pet/atlas.css
resources/pet/pet-skill.html
resources/sign/index.html
resources/sign/index.css
resources/common/layout.html
resources/common/list.css      # .yo-atlas-head
utils/render.js                # sign 无 bgImg
api/wiki/parser.js             # 奇波技能 descLevels / level
```
