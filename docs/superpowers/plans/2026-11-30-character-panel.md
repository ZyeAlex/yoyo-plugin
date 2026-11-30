# 单角色面板（第一版）Implementation Plan

> **状态（2026-11-30）：** v1 计划已执行完毕；**v2 UI / 6 槽 / CN3 公式 / 双读护栏** 以 as-built 为准，后续优化请读：  
> - 专题速查 [`docs/14-character-panel.md`](../../14-character-panel.md)  
> - 规格 [`docs/superpowers/specs/2026-11-30-character-panel-design.md`](../specs/2026-11-30-character-panel-design.md)  
> 下文保留作 v1 任务考古；其中「禁止读 equipped」「属性显示 —」「仅 5 槽」等约束 **已被 v2 覆盖**。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增 `~角色名面板`（可 `@` 只读），用新 gate 结构 `item` + `equipment` 渲染单角色信息卡。

**Architecture:** 纯函数 enrichment（`character-gear`）→ view builder（`character-panel`）→ `resources/panel/character` 模板；命令挂在 `apps/account.js`，复用 `resolveTargetQq` / `loadUidData` / panel 渲染缓存。不兼容 `equipped` / `equip_slots`。

**Tech Stack:** Yunzai plugin (ESM)、node:test、现有 `#render` / `#game` / art-template、wiki YAML（`spirit` / `accessory` / `hero`）。

**Spec:** [`docs/superpowers/specs/2026-11-30-character-panel-design.md`](../specs/2026-11-30-character-panel-design.md)

## Global Constraints

- 只读 `characters[].item`（对象 \| null）与 `characters[].equipment`（数组）；禁止读 `equipped` / `equip_slots`。
- 名称/星级：内联字段优先 → wiki → 名称最终回退 `String(item_id)`。
- 装备按 id 在 `accessories` 列表查找（`id === String(item_id)`），不走按名的 `getAccessory`。
- 属性区：HP 用角色 `hp`；攻击/防御显示 `—`；不展示 `affix` / `slots`。
- 缓存键必须是 `{uid}/char/{heroId}`（不要用 `buildPanelKey(uid, 'panel/character')`，它会丢掉 heroId，只剩 `character`）。
- 命令正则：`^#?(?!更新)(.{1,10}?)面板$`；裸 `面板` / `更新面板` 仍走现有规则。

## File map

| File | Responsibility |
|------|----------------|
| `utils/panel/character-gear.js` | 从角色取出灵子/装备并 wiki enrichment，装备补齐 5 槽 |
| `utils/panel/character-panel.js` | `findOwnedCharacter` + `buildCharacterPanel` |
| `utils/panel/__tests__/character-gear.test.mjs` | gear 单测 |
| `utils/panel/__tests__/character-panel.test.mjs` | panel view 单测 |
| `utils/panel/uid-panel.js` | 总览改为只读 `item`（去掉旧字段） |
| `utils/panel/__tests__/uid-panel.test.mjs` | 夹具改为新结构 |
| `resources/panel/character.html` + `character.css` | 信息卡 UI |
| `utils/render.js` | `panel/character` 加入自管背景 |
| `apps/account.js` | 注册 `showCharacterPanel` |
| `config/help.yaml` | 补充 `~角色名面板` 说明 |

---

### Task 1: character-gear enrichment

**Files:**
- Create: `utils/panel/character-gear.js`
- Test: `utils/panel/__tests__/character-gear.test.mjs`

**Interfaces:**
- Produces:
  - `enrichSpirit(raw, spiritMap) -> { empty, itemId, name, stars, level, icon, typeName }`
  - `enrichEquipment(raw, accessoryList) -> { empty, itemId, name, stars, level, icon, typeName, setId }`
  - `buildCharacterGear(character, { spirits?, accessories? }) -> { spirit, equipment }`  
    - `spirit`: 始终一个对象（`item == null` 时 `empty: true`）  
    - `equipment`: 长度恒为 5 的数组

- [ ] **Step 1: Write the failing test**

```js
// utils/panel/__tests__/character-gear.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCharacterGear, enrichSpirit, enrichEquipment } from '../character-gear.js'

const spirits = {
  10122: { id: '10122', name: '花之舞', rarityStars: 5, image: 'tex_icon_soulessences_10122.png' },
}

const accessories = [
  {
    id: '1210111',
    name: '测试下装',
    rarity: 4,
    typeName: '下装',
    image: 'tex_icon_equipment_item_pants_1.png',
  },
]

test('enrichSpirit prefers inline name/stars then wiki icon', () => {
  const view = enrichSpirit(
    { index: 207, item_id: 10122, name: '花之舞', stars: 5, level: 50 },
    spirits,
  )
  assert.equal(view.empty, false)
  assert.equal(view.name, '花之舞')
  assert.equal(view.stars, 5)
  assert.equal(view.level, 50)
  assert.equal(view.icon, 'tex_icon_soulessences_10122.png')
})

test('enrichSpirit null yields empty slot', () => {
  const view = enrichSpirit(null, spirits)
  assert.equal(view.empty, true)
  assert.equal(view.name, '')
  assert.equal(view.icon, '')
})

test('enrichEquipment looks up accessory by item_id', () => {
  const view = enrichEquipment(
    { index: 189, item_id: 1210111, set_id: 1270111 },
    accessories,
  )
  assert.equal(view.empty, false)
  assert.equal(view.name, '测试下装')
  assert.equal(view.stars, 4)
  assert.equal(view.typeName, '下装')
  assert.equal(view.icon, 'tex_icon_equipment_item_pants_1.png')
  assert.equal(view.setId, '1270111')
})

test('buildCharacterGear pads equipment to 5 slots', () => {
  const gear = buildCharacterGear({
    item: { item_id: 10122, name: '花之舞', stars: 5 },
    equipment: [{ item_id: 1210111 }],
  }, { spirits, accessories })

  assert.equal(gear.spirit.name, '花之舞')
  assert.equal(gear.equipment.length, 5)
  assert.equal(gear.equipment[0].empty, false)
  assert.equal(gear.equipment[1].empty, true)
  assert.equal(gear.equipment[4].empty, true)
})

test('missing wiki falls back to item_id string', () => {
  const view = enrichEquipment({ item_id: 9999999 }, accessories)
  assert.equal(view.empty, false)
  assert.equal(view.name, '9999999')
  assert.equal(view.icon, '')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test utils/panel/__tests__/character-gear.test.mjs`  
Expected: FAIL（模块不存在 / 导不出函数）

- [ ] **Step 3: Write minimal implementation**

```js
// utils/panel/character-gear.js
const EQUIP_SLOT_COUNT = 5

function emptySlot(extra = {}) {
  return {
    empty: true,
    itemId: '',
    name: '',
    stars: 0,
    level: 0,
    icon: '',
    typeName: '',
    ...extra,
  }
}

function asId(value) {
  if (value == null || value === '') return ''
  return String(value)
}

function pickStars(inline, wikiStars) {
  const n = Number(inline)
  if (Number.isFinite(n) && n > 0) return n
  const w = Number(wikiStars)
  return Number.isFinite(w) && w > 0 ? w : 0
}

export function enrichSpirit(raw, spiritMap = {}) {
  if (!raw || typeof raw !== 'object') return emptySlot({ typeName: '灵子' })
  const itemId = asId(raw.item_id ?? raw.id)
  const wiki = spiritMap?.[itemId] || spiritMap?.[Number(itemId)] || null
  const name = String(raw.name || wiki?.name || itemId || '').trim()
  const icon = String(wiki?.portraitIcon || wiki?.image2 || wiki?.image || '').trim()
  return {
    empty: false,
    itemId,
    name: name || itemId,
    stars: pickStars(raw.stars, wiki?.rarityStars ?? wiki?.rarity),
    level: Number(raw.level) || 0,
    icon,
    typeName: '灵子',
  }
}

export function enrichEquipment(raw, accessoryList = []) {
  if (!raw || typeof raw !== 'object') return emptySlot()
  const itemId = asId(raw.item_id ?? raw.id)
  const list = Array.isArray(accessoryList) ? accessoryList : Object.values(accessoryList || {})
  const wiki = list.find((row) => asId(row?.id) === itemId) || null
  const name = String(raw.name || wiki?.name || itemId || '').trim()
  const icon = String(wiki?.image || '').trim()
  return {
    empty: false,
    itemId,
    name: name || itemId,
    stars: pickStars(raw.stars, wiki?.rarity),
    level: Number(raw.level) || 0,
    icon,
    typeName: String(wiki?.typeName || '').trim(),
    setId: asId(raw.set_id ?? wiki?.suitId ?? ''),
  }
}

/**
 * @param {object} character
 * @param {{ spirits?: object, accessories?: array|object }} [maps]
 */
export function buildCharacterGear(character, maps = {}) {
  const spirit = enrichSpirit(character?.item ?? null, maps.spirits || {})
  const rawEquip = Array.isArray(character?.equipment) ? character.equipment : []
  const equipment = []
  for (let i = 0; i < EQUIP_SLOT_COUNT; i++) {
    const row = rawEquip[i]
    equipment.push(row ? enrichEquipment(row, maps.accessories || []) : emptySlot())
  }
  return { spirit, equipment }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test utils/panel/__tests__/character-gear.test.mjs`  
Expected: PASS（全部用例）

- [ ] **Step 5: Commit**

```bash
git add utils/panel/character-gear.js utils/panel/__tests__/character-gear.test.mjs
git commit -m "$(cat <<'EOF'
feat(panel): 单角色灵子/装备 enrichment（新 item/equipment）

EOF
)"
```

---

### Task 2: buildCharacterPanel view

**Files:**
- Create: `utils/panel/character-panel.js`
- Test: `utils/panel/__tests__/character-panel.test.mjs`

**Interfaces:**
- Consumes: `buildCharacterGear` from Task 1；`resolveHeroHeadIcon` / `formatPanelTime` 从现有模块
- Produces:
  - `findOwnedCharacter(uidData, heroId) -> character | null`（按 `String(character.id) === String(heroId)`）
  - `buildCharacterPanel(uidData, heroId, { heroMap, spirits, accessories }) -> view | null`  
    - 未拥有返回 `null`  
    - view 至少含：`nickname, uid, level, updatedAt, hero, spirit, equipment, stats, pageTitle, pageSubtitle`

- [ ] **Step 1: Write the failing test**

```js
// utils/panel/__tests__/character-panel.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCharacterPanel, findOwnedCharacter } from '../character-panel.js'

const heroMap = {
  101003: {
    id: 101003,
    name: '寒悠悠',
    rarityStars: 5,
    profession: '辅助',
    element: '冰',
    elementData: { name: '冰', petElem: 'tex_icon_petelem_ice.png', elementColor: '#7dd3fc' },
    headIcon: 'tex_icon_hero_l_101003.png',
  },
}

const spirits = {
  10122: { id: '10122', name: '花之舞', rarityStars: 5, image: 'tex_a.png' },
}

const accessories = [
  { id: '1210111', name: '测试下装', rarity: 4, typeName: '下装', image: 'tex_b.png' },
]

const uidData = {
  updated_at: '2026-11-30T07:45:02.942Z',
  account: { uid: 14923061903, nickname: '御坂', level: 41 },
  characters: [{
    id: 101003,
    name: '寒悠悠',
    level: 24,
    stars: 5,
    hp: 3235,
    item: { item_id: 10122, name: '花之舞', stars: 5, level: 50 },
    equipment: [{ item_id: 1210111, set_id: 1270111 }],
  }],
}

test('findOwnedCharacter matches by id', () => {
  assert.equal(findOwnedCharacter(uidData, 101003)?.name, '寒悠悠')
  assert.equal(findOwnedCharacter(uidData, '999'), null)
})

test('buildCharacterPanel builds info-card view', () => {
  const view = buildCharacterPanel(uidData, 101003, { heroMap, spirits, accessories })
  assert.equal(view.nickname, '御坂')
  assert.equal(view.uid, '14923061903')
  assert.equal(view.hero.name, '寒悠悠')
  assert.equal(view.hero.level, 24)
  assert.equal(view.hero.element, '冰')
  assert.equal(view.spirit.name, '花之舞')
  assert.equal(view.equipment.length, 5)
  assert.equal(view.equipment[0].name, '测试下装')
  assert.equal(view.stats.hp, 3235)
  assert.equal(view.stats.atk, '—')
  assert.equal(view.stats.def, '—')
  assert.equal(view.pageTitle, '寒悠悠')
})

test('buildCharacterPanel returns null when not owned', () => {
  assert.equal(buildCharacterPanel(uidData, 108001, { heroMap, spirits, accessories }), null)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test utils/panel/__tests__/character-panel.test.mjs`  
Expected: FAIL

- [ ] **Step 3: Write minimal implementation**

```js
// utils/panel/character-panel.js
import { resolveHeroHeadIcon } from '../gacha/analyze.js'
import { formatPanelTime } from './uid-panel.js'
import { buildCharacterGear } from './character-gear.js'

function heroOf(id, heroMap) {
  if (!heroMap || id == null) return null
  return heroMap[String(id)] || heroMap[id] || null
}

export function findOwnedCharacter(uidData, heroId) {
  const want = String(heroId ?? '').trim()
  if (!want) return null
  const list = Array.isArray(uidData?.characters) ? uidData.characters : []
  return list.find((row) => String(row?.id) === want) || null
}

/**
 * @returns {object|null}
 */
export function buildCharacterPanel(uidData, heroId, options = {}) {
  const character = findOwnedCharacter(uidData, heroId)
  if (!character) return null

  const heroMap = options.heroMap || null
  const wiki = heroOf(character.id, heroMap)
  const stars = Number(character.stars ?? wiki?.rarityStars ?? 0) || 0
  const elementData = wiki?.elementData && typeof wiki.elementData === 'object' ? wiki.elementData : null
  const gear = buildCharacterGear(character, {
    spirits: options.spirits || {},
    accessories: options.accessories || [],
  })

  const name = String(character.name || wiki?.name || character.id || '未知角色')
  const level = Number(character.level) || 0
  const account = uidData?.account && typeof uidData.account === 'object' ? uidData.account : {}
  const nickname = String(account.nickname || '').trim()
  const uid = String(account.uid || '').trim()

  return {
    nickname,
    uid,
    level: Number(account.level) || 0,
    updatedAt: formatPanelTime(uidData?.updated_at),
    pageTitle: name,
    pageSubtitle: [`Lv.${level}`, elementData?.name || wiki?.element || '', wiki?.profession || '']
      .filter(Boolean)
      .join(' · '),
    hero: {
      id: character.id,
      name,
      level,
      stars,
      isFive: stars >= 5,
      hp: Number(character.hp) || 0,
      element: String(elementData?.name || wiki?.element || '').trim(),
      elementColor: elementData?.elementColor || '',
      elementIcon: elementData?.petElem || '',
      profession: String(wiki?.profession || '').trim(),
      headIcon: resolveHeroHeadIcon(character.id, heroMap),
    },
    spirit: gear.spirit,
    equipment: gear.equipment,
    stats: {
      hp: Number(character.hp) || 0,
      atk: '—',
      def: '—',
    },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test utils/panel/__tests__/character-panel.test.mjs`  
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add utils/panel/character-panel.js utils/panel/__tests__/character-panel.test.mjs
git commit -m "$(cat <<'EOF'
feat(panel): buildCharacterPanel 单角色信息卡 view

EOF
)"
```

---

### Task 3: UID 总览改为只读 `item`

**Files:**
- Modify: `utils/panel/uid-panel.js`（`resolveWeapon` / `buildCharacter`）
- Modify: `utils/panel/__tests__/uid-panel.test.mjs`

**Interfaces:**
- Consumes: 角色上的 `item`（对象 \| null / 缺省）
- Produces: `featured.weapon` / `weaponStars` 来自 `item`（无则空串 / 0）；删除对 `equipped` / `equip_slots` / `items` 索引回退的依赖

- [ ] **Step 1: Update failing fixtures/tests first**

把 `uid-panel.test.mjs` 里角色夹具改为：

```js
// 西芙：无灵子
{ id: 108001, name: '西芙', level: 1, stars: 5, hp: 200, item: null }

// 枫糖：有灵子
{
  id: 199008,
  name: '枫糖',
  level: 27,
  stars: 4,
  hp: 1876,
  item: { item_id: 190, name: '今日风平浪静', stars: 4 },
}
```

删除整段 `items: [...]`（buildUidPanel 不再需要）。  
删除测试 `buildUidPanel falls back to the first equipped slot`，改为：

```js
test('buildUidPanel reads spirit from character.item only', () => {
  const view = buildUidPanel({
    account: { uid: '1', nickname: '旅者', level: 2 },
    characters: [{
      id: 199008,
      name: '',
      level: 3,
      stars: 4,
      item: { item_id: 8, name: '苍鹰图腾', stars: 3 },
    }],
  }, { heroMap })

  assert.equal(view.featured.name, '枫糖')
  assert.equal(view.featured.weapon, '苍鹰图腾')
  assert.equal(view.featured.weaponStars, 3)
})
```

- [ ] **Step 2: Run tests to verify failure/outdated asserts**

Run: `node --test utils/panel/__tests__/uid-panel.test.mjs`  
Expected: 旧实现仍读 `equipped` 时，新夹具下 `featured.weapon` 会空 → FAIL

- [ ] **Step 3: Patch uid-panel.js**

替换 `resolveWeapon`：

```js
function resolveWeapon(character) {
  const item = character?.item
  if (!item || typeof item !== 'object') return null
  const name = String(item.name || '').trim()
  if (!name) return null
  return {
    name,
    stars: Number(item.stars) || 0,
  }
}
```

`buildCharacter` 改为 `resolveWeapon(character)`（去掉 `itemsByIndex` 参数）。  
`buildUidPanel` 删除 `items` / `itemsByIndex` 构建，map 时只传 `(character, heroMap)`。

- [ ] **Step 4: Run tests**

Run: `node --test utils/panel/__tests__/uid-panel.test.mjs`  
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add utils/panel/uid-panel.js utils/panel/__tests__/uid-panel.test.mjs
git commit -m "$(cat <<'EOF'
refactor(panel): UID 总览灵子只读 characters[].item

EOF
)"
```

---

### Task 4: 信息卡模板 + render 背景

**Files:**
- Create: `resources/panel/character.html`
- Create: `resources/panel/character.css`
- Modify: `utils/render.js`（自管背景名单加入 `panel/character`）

**Interfaces:**
- Consumes: Task 2 的 view 字段（`hero`, `spirit`, `equipment[]`, `stats`, `nickname`, `uid`, …）
- Produces: 可被 `render(e, 'panel/character', view, …)` 截图的页面

- [ ] **Step 1: Add character.css**

新建 `resources/panel/character.css`，复用 `panel/index.css` / `gacha/index.css` 的天空装饰与顶栏气质，重点布局：

- `.ap-char-panel` 主卡
- `.ap-char-hero`：头像 + 名称/Lv/元素职业
- `.ap-char-spirit`：单槽灵子（空槽 `.is-empty`）
- `.ap-char-equip`：5 槽网格
- `.ap-char-stats`：HP / 攻击 / 防御三行

图标路径约定与总览一致：`{{pluResPath}}/UI/{{icon}}`，`onerror` 回退 `common/hero/icon.png`（装备/灵子可用同一回退或隐藏）。

- [ ] **Step 2: Add character.html**

```html
{{extend layout}}

{{block 'css'}}
<link rel="stylesheet" type="text/css" href="{{pluResPath}}/gacha/index.css" />
<link rel="stylesheet" type="text/css" href="{{pluResPath}}/panel/index.css" />
<link rel="stylesheet" type="text/css" href="{{pluResPath}}/panel/character.css" />
{{/block}}

{{block 'main'}}
<div class="ap-gacha-page ap-uid-page ap-char-panel-page">
  <!-- 可复用 index 的 ap-sky-decor / ap-masthead 结构：logo + nickname/UID -->
  <header class="ap-masthead">…</header>

  <section class="ap-char-panel">
    <div class="ap-char-hero">
      <img class="ap-char-hero-icon" src="{{pluResPath}}/UI/{{hero.headIcon}}" … />
      <div>
        <h1>{{hero.name}}</h1>
        <p>Lv.{{hero.level}} · {{hero.element}} · {{hero.profession}}</p>
      </div>
    </div>

    <div class="ap-char-spirit {{if spirit.empty}}is-empty{{/if}}">
      <div class="label">灵子</div>
      {{if !spirit.empty}}
      <img src="{{pluResPath}}/UI/{{spirit.icon}}" … />
      <div>{{spirit.name}} · {{spirit.stars}}★{{if spirit.level}} · Lv.{{spirit.level}}{{/if}}</div>
      {{else}}
      <div class="empty">未装备</div>
      {{/if}}
    </div>

    <div class="ap-char-equip">
      <div class="label">装备</div>
      <div class="slots">
        {{each equipment slot}}
        <div class="slot {{if slot.empty}}is-empty{{/if}}">
          {{if !slot.empty}}
          <img src="{{pluResPath}}/UI/{{slot.icon}}" … />
          <span>{{slot.name}}</span>
          <span>{{slot.stars}}★</span>
          {{else}}
          <span class="empty">空</span>
          {{/if}}
        </div>
        {{/each}}
      </div>
    </div>

    <div class="ap-char-stats">
      <div><span>生命</span><b>{{stats.hp}}</b></div>
      <div><span>攻击</span><b>{{stats.atk}}</b></div>
      <div><span>防御</span><b>{{stats.def}}</b></div>
    </div>
  </section>
</div>
{{/block}}
```

实现时把 `…` 补全为与 `resources/panel/index.html` 同风格的完整 markup（天空装饰、masthead、onerror），不要留下占位注释。

- [ ] **Step 3: Whitelist background in render.js**

把条件改为：

```js
if (p === 'sign/index' || p === 'help/index' || p === 'gacha/index' || p === 'panel/index' || p === 'panel/list' || p === 'panel/character') {
```

- [ ] **Step 4: Smoke-check templates exist**

Run: `test -f resources/panel/character.html && test -f resources/panel/character.css && rg -n "panel/character" utils/render.js`  
Expected: 文件存在且 render 命中一行

- [ ] **Step 5: Commit**

```bash
git add resources/panel/character.html resources/panel/character.css utils/render.js
git commit -m "$(cat <<'EOF'
feat(panel): 单角色信息卡模板与自管背景

EOF
)"
```

---

### Task 5: 命令接线 + 帮助文案

**Files:**
- Modify: `apps/account.js`
- Modify: `config/help.yaml`

**Interfaces:**
- Consumes: `buildCharacterPanel`；`game.getHeroId` / `game.heros` / `game.spirits` / `game.accessories`
- Produces: 消息命令 `showCharacterPanel`

- [ ] **Step 1: Register rule (after bare 面板 rule)**

```js
import { buildCharacterPanel } from '../utils/panel/character-panel.js'

// rule 数组中，在 `^#?(更新)?面板$` 之后追加：
{
  reg: '^#?(?!更新)(.{1,10}?)面板$',
  fnc: showCharacterPanel,
},
```

- [ ] **Step 2: Implement showCharacterPanel**

```js
async function showCharacterPanel(e, nameRaw) {
  const rulePrefix = getDisplayPrefix()
  const name = String(nameRaw || '').trim()
  if (!name) return false

  const qq = resolveTargetQq(e)
  const isOther = qq && qq !== String(e.user_id)
  const uid = await user.getActiveUid(qq)

  if (!uid) {
    await e.reply(
      isOther
        ? '对方还没有账号数据哦~'
        : `你还没有账号数据哦~ 请发「${rulePrefix}导入数据」采集后再试。`,
    )
    return true
  }

  const uidData = loadUidData(uid, setting.yunzaiPath)
  if (!uidData) {
    await e.reply(
      isOther
        ? `对方 UID ${uid} 还没有游戏数据。`
        : `当前 UID ${uid} 还没有游戏数据。请发「${rulePrefix}导入数据」采集后再试。`,
    )
    return true
  }

  const heroId = game.getHeroId(name)
  if (!heroId) {
    await e.reply(`没有找到角色「${name}」`)
    return true
  }

  const view = buildCharacterPanel(uidData, heroId, {
    heroMap: game.heros,
    spirits: game.spirits,
    accessories: game.accessories,
  })
  if (!view) {
    const official = game.heros?.[heroId]?.name || name
    await e.reply(
      isOther
        ? `对方还没有「${official}」`
        : `当前 UID 还没有「${official}」`,
    )
    return true
  }

  return await render(e, 'panel/character', view, {
    cache: 'panel',
    cacheKey: `${uid}/char/${heroId}`,
  })
}
```

注意：Yunzai 规则若把捕获组作为第二参传入则用 `nameRaw`；若运行时未传入，则从 `e.msg` 用同一正则再取一组。以仓库其它 `fnc(e, …)` 用法为准（参考 `apps/atlas.js` / `uid`）。

- [ ] **Step 3: Update help.yaml**

在账号分组、`#面板` 旁增加：

```yaml
  - title: "#寒悠悠面板"
    icon: "tex_icon_currency_home.png"
    desc: "单角色面板（可换角色名，可@他人）"
```

并把原 `#面板` 的 desc 改成更明确的「UID 角色总览」。

- [ ] **Step 4: Run all panel unit tests**

Run: `node --test utils/panel/__tests__/*.test.mjs`  
Expected: 全部 PASS

- [ ] **Step 5: Commit**

```bash
git add apps/account.js config/help.yaml
git commit -m "$(cat <<'EOF'
feat(panel): 接入 ~角色名面板 命令（支持@只读）

EOF
)"
```

---

## Spec coverage checklist

| Spec 要求 | Task |
|-----------|------|
| 只消费 `item` / `equipment` | 1, 3 |
| `~名面板` + `@` 只读 | 5 |
| 信息卡：角色/灵子/5 装备/属性占位 | 2, 4 |
| wiki 按 id enrichment + 回退 | 1 |
| 错误文案 | 5 |
| 缓存 `{uid}/char/{heroId}` + 更新面板整清 | 5（clear 沿用现有） |
| 去掉 uid-panel 旧字段 | 3 |
| 自管背景 | 4 |
| 帮助文案 | 5 |
| 不展示 affix/slots/真实攻防 | 2, 4（显式 `—`） |

## Plan self-review notes

- 无 TBD 占位；Task 4 HTML 要求补全 markup，不得留 `…` 提交。
- `buildPanelKey` 故意不用在单角色页，避免 heroId 丢失。
- `enrichSpirit` / `enrichEquipment` / `buildCharacterPanel` 签名在后续 Task 一致。
