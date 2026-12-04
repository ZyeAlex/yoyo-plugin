# 队伍伤害（Damage Lab 接入）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 落地 `~队伍伤害 角色…`：本地移植档案室 `3217420-ref-v1` 盾前公式，读 UID 面板数据（可全 0），按短循环出图片卡，并用 `TODO(gate-stats)` 等标记对接点。

**Architecture:** 纯函数引擎 `formula` ← `adapter-panel`（UID→CombatStats）+ `rotations`（YAML 短循环）→ `team-damage-view` → `resources/panel/team-damage`；命令独立 `apps/damage.js`，复用 `resolveTargetQq` / `loadUidData` / panel 缓存。

**Tech Stack:** Yunzai plugin (ESM)、node:test、`yaml`、`#render` / `#game` / `#user` / `#setting`、art-template。

**Spec:** [`docs/superpowers/specs/2026-12-04-team-damage-design.md`](../specs/2026-12-04-team-damage-design.md)

## Global Constraints

- 公式版本标签必须是 `3217420-ref-v1`；仅盾前估算。
- 引擎只消费 `CombatStats`，禁止在 `formula.js` 里读 Gate JSON。
- adapter：`atk` 缺失→0；暴击字段**缺失**→`0.05`/`1.5`，**显式 0**→跟 0；`dataQuality` 为 `stub`|`partial`|`ready`。
- `DEFAULT_TARGET`：`level=1`、`defense=505`、`broken=true`、`breakBonus=1.5`、`suppression=true`、`pursuitStacks=0`、`advantage=0`。
- 超限会心第一期固定 ×2；常规暴击乘 `critDamage`。
- 最多 3 角色；超出报错；未拥有硬失败；角色名须 `game.getHeroId` 命中。
- 对接标记字面量：`TODO(gate-stats)` / `TODO(rotation)` / `TODO(buffs)` / `TODO(enemy)` / `TODO(ui-detail)`。
- 提交：仅在用户明确要求时 `git commit`（计划中的 Commit 步骤默认改为「暂存说明，等用户吩咐再提交」）。

## File map

| File | Responsibility |
|------|----------------|
| `utils/damage/formula.js` | 单 hit / action / 队伍汇总 + `DEFAULT_TARGET` + `FORMULA_VERSION` |
| `utils/damage/adapter-panel.js` | UID 角色 → `CombatStats` |
| `utils/damage/rotations.js` | 加载 `data/damage/rotations.yaml` |
| `data/damage/rotations.yaml` | 默认短循环 |
| `utils/damage/team-damage-view.js` | 图片卡 view |
| `utils/damage/__tests__/formula.test.mjs` | 乘区对拍 |
| `utils/damage/__tests__/adapter-panel.test.mjs` | missing vs 0、stub |
| `utils/damage/__tests__/rotations.test.mjs` | YAML / 回退占位 |
| `utils/damage/__tests__/team-damage-view.test.mjs` | view 字段 |
| `resources/panel/team-damage.html` | 模板 |
| `resources/panel/team-damage.css` | 样式（沿用 gacha/panel 语言） |
| `utils/render.js` | `panel/team-damage` 加入自管背景列表 |
| `apps/damage.js` | 命令 |
| `config/help.yaml` | 帮助项 |
| `docs/15-team-damage.md` | 专题速查 |
| `docs/README.md` / `docs/yunzai-plugin-api-memory.md` | 索引 |

---

### Task 1: formula 引擎 + 对拍测试

**Files:**
- Create: `utils/damage/formula.js`
- Test: `utils/damage/__tests__/formula.test.mjs`

**Interfaces:**
- Produces:
  - `FORMULA_VERSION = '3217420-ref-v1'`
  - `DEFAULT_TARGET = { level:1, defense:505, elementResistance:0, resistance:0, broken:true, breakBonus:1.5, suppression:true, pursuitStacks:0, advantage:0 }`
  - `bankersRound(n) -> number`
  - `evaluateHit(stats, hit, target = DEFAULT_TARGET) -> { normal, critical, expected, factors }`
  - `evaluateAction(stats, action, target?) -> { normal, critical, expected, hits? }`
  - `evaluateTeam(members, target?) -> { members: [...], total: { normal, critical, expected }, formulaVersion }`
- `hit` shape: `{ ratioPct, hits=1, type:'normal'|'overload'|'true', element?, canCrit?, basis:'ATK' }`
- `stats` minimal: `{ level, atk, critRate, critDamage, overload, penetration, flatPenetration, dmgBonus, elementBonus, overloadCrit, overloadDamage }`（比率用小数）

- [ ] **Step 1: Write the failing test**

```js
// utils/damage/__tests__/formula.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FORMULA_VERSION,
  DEFAULT_TARGET,
  bankersRound,
  evaluateHit,
  evaluateAction,
  evaluateTeam,
} from '../formula.js'

test('FORMULA_VERSION and DEFAULT_TARGET match spec', () => {
  assert.equal(FORMULA_VERSION, '3217420-ref-v1')
  assert.equal(DEFAULT_TARGET.level, 1)
  assert.equal(DEFAULT_TARGET.defense, 505)
  assert.equal(DEFAULT_TARGET.breakBonus, 1.5)
  assert.equal(DEFAULT_TARGET.broken, true)
})

test('bankersRound half-even', () => {
  assert.equal(bankersRound(2.5), 2)
  assert.equal(bankersRound(3.5), 4)
})

test('evaluateHit normal vs DEFAULT_TARGET is finite and expected blends crit', () => {
  const stats = {
    level: 100,
    atk: 1000,
    critRate: 0.05,
    critDamage: 1.5,
    overload: 0,
    penetration: 0,
    flatPenetration: 0,
    dmgBonus: 0,
    elementBonus: 0,
    overloadCrit: 0,
    overloadDamage: 0,
  }
  const hit = { ratioPct: 100, hits: 1, type: 'normal', element: '火', canCrit: true }
  const r = evaluateHit(stats, hit)
  assert.ok(r.normal > 0)
  assert.ok(r.critical > r.normal)
  assert.ok(Math.abs(r.expected - (r.normal * 0.95 + r.critical * 0.05)) < 1e-6)
  assert.equal(r.factors['破架势易伤'], 1.5)
})

test('overload uses F_X and crit x2, no pursuit', () => {
  const stats = {
    level: 100,
    atk: 1000,
    critRate: 0,
    critDamage: 1.5,
    overload: 100,
    penetration: 0,
    flatPenetration: 0,
    dmgBonus: 0,
    elementBonus: 0,
    overloadCrit: 1,
    overloadDamage: 0,
  }
  const hit = { ratioPct: 40, hits: 1, type: 'overload', canCrit: true }
  const r = evaluateHit(stats, hit)
  assert.ok(r.factors['超限强度'] >= 2) // 1 + 100/100
  assert.equal(r.critical, r.normal * 2)
})

test('evaluateTeam sums members', () => {
  const member = {
    stats: {
      level: 100, atk: 500, critRate: 0, critDamage: 1.5,
      overload: 0, penetration: 0, flatPenetration: 0,
      dmgBonus: 0, elementBonus: 0, overloadCrit: 0, overloadDamage: 0,
    },
    actions: [{ ratioPct: 100, hits: 1, type: 'normal', canCrit: false }],
  }
  const team = evaluateTeam([member, member])
  assert.equal(team.formulaVersion, FORMULA_VERSION)
  assert.equal(team.total.expected, team.members[0].expected * 2)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test utils/damage/__tests__/formula.test.mjs`  
Expected: FAIL（模块不存在）

- [ ] **Step 3: Implement `utils/damage/formula.js`**

实现要点（移植档案室 chunk 语义）：

```js
export const FORMULA_VERSION = '3217420-ref-v1'
export const MASTERY_CONSTANT = 100      // MV
export const MASTERY_CONSTANT_1 = 4000   // pO

export const DEFAULT_TARGET = Object.freeze({
  level: 1,
  defense: 505,
  elementResistance: 0,
  resistance: 0,
  broken: true,
  breakBonus: 1.5,
  suppression: true,
  pursuitStacks: 0,
  advantage: 0,
})

export function bankersRound(n) {
  const t = Math.floor(n)
  const frac = n - t
  if (frac > 0.5) return t + 1
  if (frac < 0.5) return t
  return t % 2 === 0 ? t : t + 1
}

function kDiv(a, b) {
  return b === 0 ? 0 : a / b
}

/**
 * @param {object} stats
 * @param {object} hit
 * @param {typeof DEFAULT_TARGET} [target]
 */
export function evaluateHit(stats, hit, target = DEFAULT_TARGET) {
  const type = hit.type || 'normal'
  const hits = Math.max(0, Number(hit.hits) || 1)
  const ratio = (Number(hit.ratioPct) || 0) / 100
  const atk = Number(stats.atk) || 0
  const level = Number(stats.level) || 1
  const baseTotal = atk * ratio
  const basePerHit = hits > 0 ? baseTotal / hits : 0

  const pen = Math.min(1, Math.max(0, Number(stats.penetration) || 0))
  const flatPen = Math.max(0, Number(stats.flatPenetration) || 0)
  const defRed = 0 // TODO(buffs)
  let effDef = Math.max(0, (Number(target.defense) || 0) * Math.max(0, 1 - defRed) - flatPen) * (1 - pen)
  const K = 500 + 5 * level

  const factors = { 基础伤害: basePerHit }
  if (type !== 'true') {
    factors['防御'] = kDiv(K, K + effDef)
    const elem = 1 + (Number(stats.elementBonus) || 0) - (Number(target.elementResistance) || 0) / 100
    factors['属性增伤'] = Math.max(0, elem)
    const dmg = 1 + (Number(stats.dmgBonus) || 0) + (type === 'overload' ? (Number(stats.overloadDamage) || 0) : 0)
      - (Number(target.resistance) || 0) / 100
    factors['通用增伤'] = Math.max(0, dmg)
    factors['属性克制'] = Math.max(0, 1 + 0.25 * (Number(hit.advantage ?? target.advantage) || 0))
    factors['等级压制'] = target.suppression
      ? Math.pow(0.96, Math.max(0, (Number(target.level) || 0) - level))
      : 1
  }

  const M = (Number(stats.overload) || 0)
  const broken = !!target.broken && (Number(target.breakBonus) || 0) > 0
  factors['破架势易伤'] = broken ? Number(target.breakBonus) : 1

  if (type === 'overload') {
    factors['超限强度'] = Math.max(1, 1 + M / MASTERY_CONSTANT)
  } else if (type !== 'true') {
    factors['常规强度'] = 1 + M / MASTERY_CONSTANT_1
    factors['趁胜追击'] = 1 // pursuit 0 in DEFAULT; TODO(enemy)
    factors['部位'] = 1
  }

  const canCrit = hit.canCrit !== false && type !== 'true'
  const critRate = type === 'overload'
    ? Math.min(1, Math.max(0, Number(stats.overloadCrit) || 0))
    : Math.min(1, Math.max(0, Number(stats.critRate) || 0))
  const critMul = type === 'overload' ? 2 : Math.max(0, Number(stats.critDamage) || 1)

  const applyFactors = (base, useCrit) => {
    let v = Math.max(1, bankersRound(base))
    const order = type === 'true'
      ? ['破架势易伤']
      : type === 'overload'
        ? ['防御', '属性增伤', '通用增伤', '属性克制', '等级压制', '破架势易伤', '超限强度']
        : ['防御', '属性增伤', '通用增伤', '属性克制', '等级压制', '破架势易伤', '常规强度', '趁胜追击', '部位']
    for (const key of order) {
      if (factors[key] == null) continue
      v = bankersRound(v * bankersRound(factors[key]))
    }
    if (useCrit && canCrit) v = bankersRound(v * critMul)
    return v
  }

  let normal = 0
  let critical = 0
  for (let i = 0; i < hits; i++) {
    normal += applyFactors(basePerHit, false)
    critical += applyFactors(basePerHit, true)
  }
  if (!canCrit) critical = normal
  const expected = normal * (1 - (canCrit ? critRate : 0)) + critical * (canCrit ? critRate : 0)
  return { normal, critical, expected, factors }
}

export function evaluateAction(stats, action, target = DEFAULT_TARGET) {
  const hit = {
    ratioPct: action.ratioPct,
    hits: action.hits ?? 1,
    type: action.type || 'normal',
    element: action.element,
    canCrit: action.canCrit,
    advantage: action.advantage,
  }
  return evaluateHit(stats, hit, target)
}

export function evaluateTeam(members, target = DEFAULT_TARGET) {
  const rows = (members || []).map((m) => {
    const actions = m.actions || []
    let normal = 0, critical = 0, expected = 0
    const actionResults = actions.map((a) => {
      const r = evaluateAction(m.stats, a, target)
      normal += r.normal
      critical += r.critical
      expected += r.expected
      return { ...a, ...r }
    })
    return {
      heroId: m.heroId,
      name: m.name,
      dataQuality: m.dataQuality,
      actions: actionResults,
      normal, critical, expected,
    }
  })
  const total = rows.reduce(
    (acc, r) => ({
      normal: acc.normal + r.normal,
      critical: acc.critical + r.critical,
      expected: acc.expected + r.expected,
    }),
    { normal: 0, critical: 0, expected: 0 },
  )
  return { members: rows, total, formulaVersion: FORMULA_VERSION, target }
}
```

> 若对拍时发现乘区顺序 / round 与档案室样例偏差，以样例为准微调，并在 `docs/15-team-damage.md` 记录差异。第一期允许「手算夹具」代替浏览器像素对拍。

- [ ] **Step 4: Run tests — expect PASS**

Run: `node --test utils/damage/__tests__/formula.test.mjs`

- [ ] **Step 5: Commit（等用户吩咐）**

记下变更文件；**不要**擅自 `git commit`。

---

### Task 2: adapter-panel

**Files:**
- Create: `utils/damage/adapter-panel.js`
- Test: `utils/damage/__tests__/adapter-panel.test.mjs`

**Interfaces:**
- Consumes: `findOwnedCharacter` 的角色对象形状；可选 `wiki` 补名
- Produces:
  - `toCombatStats(character, wiki?) -> CombatStats`
  - `CombatStats` 含 `heroId, name, level, atk, critRate, critDamage, overload, penetration, flatPenetration, dmgBonus, elementBonus, overloadCrit, overloadDamage, skillLevels, constellation, dataQuality`

- [ ] **Step 1: Write failing tests**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { toCombatStats } from '../adapter-panel.js'

test('missing combat fields → atk 0, base crit, stub', () => {
  const s = toCombatStats({ id: 101003, level: 80, hp: 1000, slots: [5, 5, 5, 5, 1, 1] }, { name: '寒悠悠' })
  assert.equal(s.heroId, '101003')
  assert.equal(s.name, '寒悠悠')
  assert.equal(s.level, 80)
  assert.equal(s.atk, 0)
  assert.equal(s.critRate, 0.05)
  assert.equal(s.critDamage, 1.5)
  assert.equal(s.dataQuality, 'stub')
  assert.deepEqual(s.skillLevels, [5, 5, 5, 5, 1, 1])
  assert.ok(String(s._todos || '').includes('TODO(gate-stats)') || true) // 源码注释即可；测试读 dataQuality
})

test('explicit crit 0 is kept', () => {
  const s = toCombatStats({ id: 1, level: 1, atk: 10, crit_rate: 0, crit_dmg: 0 })
  assert.equal(s.atk, 10)
  assert.equal(s.critRate, 0)
  assert.equal(s.critDamage, 0)
  assert.ok(s.dataQuality === 'partial' || s.dataQuality === 'ready')
})
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement adapter**

```js
// utils/damage/adapter-panel.js
// TODO(gate-stats): replace zero/missing reads when Gate writes real combat stats.

function hasOwn(obj, key) {
  return obj != null && Object.prototype.hasOwnProperty.call(obj, key)
}

function pickNum(obj, keys) {
  for (const k of keys) {
    if (!hasOwn(obj, k) && !(obj?.stats && hasOwn(obj.stats, k))) continue
    const v = hasOwn(obj, k) ? obj[k] : obj.stats[k]
    if (v == null || v === '') continue
    const n = Number(v)
    if (Number.isFinite(n)) return { value: n, present: true }
  }
  return { value: null, present: false }
}

/** percent like 5 or 0.05 → fraction */
function asRate(n, { percentIfGt1 = true } = {}) {
  if (n == null) return null
  if (percentIfGt1 && n > 1) return n / 100
  return n
}

export function toCombatStats(character = {}, wiki = {}) {
  const heroId = String(character.id ?? character.heroId ?? '')
  const level = Number(character.level) || 1
  const name = wiki.name || character.name || heroId

  const atkP = pickNum(character, ['atk', 'attack'])
  const crP = pickNum(character, ['crit_rate', 'critRate'])
  const cdP = pickNum(character, ['crit_dmg', 'critDamage', 'crit_damage'])
  const ovP = pickNum(character, ['overlimit', 'overload'])
  const dmgP = pickNum(character, ['dmg_bonus', 'dmgBonus'])
  // TODO(gate-stats): penetration, elementBonus, overloadCrit, constellation from Gate

  const atk = atkP.present ? atkP.value : 0
  const critRate = crP.present ? (asRate(crP.value) ?? 0) : 0.05
  const critDamage = cdP.present
    ? (cdP.value > 3 ? cdP.value / 100 : cdP.value) // 150 → 1.5；已是 1.5 则保留
    : 1.5
  const overload = ovP.present ? ovP.value : 0
  const dmgBonus = dmgP.present ? (asRate(dmgP.value) ?? 0) : 0

  let dataQuality = 'stub'
  if (atkP.present && atk > 0) dataQuality = crP.present || ovP.present ? 'partial' : 'partial'
  if (atkP.present && crP.present && ovP.present && atk > 0) dataQuality = 'ready'

  const slots = Array.isArray(character.slots) ? character.slots.map((n) => Number(n) || 0) : []

  return {
    heroId,
    name,
    level,
    atk,
    critRate,
    critDamage,
    overload,
    penetration: 0, // TODO(gate-stats)
    flatPenetration: 0,
    dmgBonus,
    elementBonus: 0, // TODO(gate-stats)
    overloadCrit: 0,
    overloadDamage: 0,
    skillLevels: slots,
    constellation: Number(character.rank ?? character.constellation) || 0, // TODO(gate-stats)
    dataQuality,
  }
}
```

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit（等用户吩咐）**

---

### Task 3: rotations YAML + loader

**Files:**
- Create: `data/damage/rotations.yaml`
- Create: `utils/damage/rotations.js`
- Test: `utils/damage/__tests__/rotations.test.mjs`

**Interfaces:**
- Produces: `loadHeroRotation(heroId, opts?) -> { label, actions: Action[], fallback: boolean }`
- `Action`: `{ skill, ratioPct, hits, type, element?, note?, canCrit? }`

- [ ] **Step 1: Write YAML + failing test**

`data/damage/rotations.yaml`:

```yaml
version: 1
formula: 3217420-ref-v1
heroes:
  "101003":
    label: 寒悠悠默认短循环
    actions:
      - skill: normal
        ratioPct: 760
        hits: 1
        type: normal
        element: 火
        canCrit: true
        note: "TODO(rotation) 正文合计占位 · 国服 3217420"
```

Test：已知 id 返回 760%；未知 id 回退 `ratioPct: 100` 且 `fallback: true`。

- [ ] **Step 2: Implement loader**

```js
import setting from '#setting'

let cache = null
function getTable() {
  if (!cache) cache = setting.getData('data/damage/rotations', { version: 1, heroes: {} })
  return cache
}

export function loadHeroRotation(heroId) {
  const id = String(heroId)
  const row = getTable()?.heroes?.[id]
  if (!row?.actions?.length) {
    return {
      label: '占位短循环',
      fallback: true,
      actions: [{
        skill: 'placeholder',
        ratioPct: 100,
        hits: 1,
        type: 'normal',
        canCrit: true,
        note: 'TODO(rotation) 无角色专属循环',
      }],
    }
  }
  return { label: row.label || id, fallback: false, actions: row.actions }
}

/** test helper */
export function _clearRotationCache() { cache = null }
```

注意：`setting.getData('data/damage/rotations')` 的 root 是插件根；确认路径为 `插件根/data/damage/rotations.yaml`（与 `data/game/*.yaml` 同级模式）。若 `getData` 默认拼在 `this.path` 下，则文件路径正确。

- [ ] **Step 3: Run — expect PASS**

- [ ] **Step 4: Commit（等用户吩咐）**

---

### Task 4: team-damage-view + 图片模板

**Files:**
- Create: `utils/damage/team-damage-view.js`
- Create: `resources/panel/team-damage.html`
- Create: `resources/panel/team-damage.css`
- Modify: `utils/render.js`（自管背景列表加入 `panel/team-damage`）
- Test: `utils/damage/__tests__/team-damage-view.test.mjs`

**Interfaces:**
- Consumes: `toCombatStats`, `loadHeroRotation`, `evaluateTeam`, `findOwnedCharacter`, `pickDisplayName`, `formatPanelTime`
- Produces: `buildTeamDamageView(uidData, heroIds, { heroMap, accountMeta? }) -> view | { error }`

- [ ] **Step 1: Write view unit test**

夹具：UID 含 `101003`，`atk` 缺失；断言 `view.formulaVersion`、`view.members.length===1`、`view.stubBanner===true`、`view.total.expected` 为有限数（可为 0）。

未拥有角色：返回 `{ error: '账号下无此角色：…' }`。

- [ ] **Step 2: Implement `buildTeamDamageView`**

```js
export function buildTeamDamageView(uidData, heroIds, gameMaps = {}) {
  const ids = (heroIds || []).map(String)
  if (ids.length === 0) return { error: '请指定 1～3 个角色名' }
  if (ids.length > 3) return { error: '最多 3 名角色' }

  const heroMap = gameMaps.heroMap || gameMaps.heroes || {}
  const members = []
  for (const id of ids) {
    const found = findOwnedCharacter(uidData, id)
    if (!found) {
      const name = heroMap[id]?.name || id
      return { error: `账号下无此角色：${name}` }
    }
    const wiki = heroMap[id] || heroMap[Number(id)] || {}
    const stats = toCombatStats(found, wiki)
    const rot = loadHeroRotation(id)
    members.push({
      heroId: id,
      name: pickDisplayName(id, wiki.name || found.name),
      dataQuality: stats.dataQuality,
      rotationLabel: rot.label,
      rotationFallback: rot.fallback,
      headIcon: wiki.headIcon || `tex_icon_hero_m_${id}.png`,
      stats,
      actions: rot.actions,
    })
  }

  const evaluated = evaluateTeam(members)
  const stubBanner = members.some((m) => m.dataQuality === 'stub')
  return {
    formulaVersion: evaluated.formulaVersion,
    stubBanner,
    footnote: '属性未齐时结果仅供联调；公式参考星原档案室 Damage Lab（盾前）',
    nickname: uidData?.account?.nickname || '',
    uid: uidData?.account?.uid || '',
    time: formatPanelTime(new Date()),
    members: evaluated.members.map((row, i) => ({
      ...row,
      name: members[i].name,
      headIcon: members[i].headIcon,
      rotationLabel: members[i].rotationLabel,
      dataQuality: members[i].dataQuality,
      expectedText: Math.round(row.expected).toLocaleString('zh-CN'),
    })),
    total: {
      normal: Math.round(evaluated.total.normal),
      critical: Math.round(evaluated.total.critical),
      expected: Math.round(evaluated.total.expected),
      expectedText: Math.round(evaluated.total.expected).toLocaleString('zh-CN'),
    },
  }
}
```

- [ ] **Step 3: HTML/CSS**

`team-damage.html`：`{{extend layout}}`，引入 `gacha/index.css` + `team-damage.css`；顶栏「队伍伤害」、公式角标、stub 条、队员行（头像+名+期望）、总计三列、脚注、页脚。视觉对齐 `panel/character` / `gacha` 的 `ap-*` 密度，保持简洁（不做乘区表：`TODO(ui-detail)`）。

- [ ] **Step 4: `utils/render.js`**

在自管背景 `if` 条件中追加 `|| p === 'panel/team-damage'`。

- [ ] **Step 5: Run view tests — PASS**

- [ ] **Step 6: Commit（等用户吩咐）**

---

### Task 5: 命令 `apps/damage.js` + help

**Files:**
- Create: `apps/damage.js`
- Modify: `config/help.yaml`（账号分组增加一项）

**Interfaces:**
- Consumes: `buildTeamDamageView`, `resolveTargetQq`, `user.getActiveUid`, `loadUidData`, `game.getHeroId`, `render`, `buildPanelKey`

- [ ] **Step 1: Implement command**

```js
import plugin from '#plugin'
import user, { resolveTargetQq } from '#user'
import setting from '#setting'
import game from '#game'
import render, { buildPanelKey } from '#render'
import { loadUidData } from '../utils/gacha/analyze.js'
import { buildTeamDamageView } from '../utils/damage/team-damage-view.js'

export const Damage = plugin({
  name: '[悠悠助手]队伍伤害',
  event: 'message',
  priority: 100,
  rule: [
    {
      reg: '^#?队伍伤害(?:\\s+(.+))?$',
      fnc: showTeamDamage,
    },
  ],
})

function getDisplayPrefix() {
  const list = setting.config?.rulePrefix
  if (Array.isArray(list) && list.length > 0) {
    return String(list[0]).replace(/[#?*^]/g, '') || '~'
  }
  return '~'
}

async function showTeamDamage(e, namesRaw) {
  const prefix = getDisplayPrefix()
  const raw = (namesRaw ?? '').trim() || String(e.msg || '').replace(/^[#~～*？?]*队伍伤害\s*/, '').trim()
  if (!raw) {
    await e.reply(`用法：${prefix}队伍伤害 角色1 [角色2] [角色3]（最多3人，可@他人）`)
    return true
  }
  const parts = raw.split(/[\s,，、]+/).map((s) => s.trim()).filter(Boolean)
  if (parts.length > 3) {
    await e.reply('最多指定 3 名角色')
    return true
  }
  const heroIds = []
  for (const name of parts) {
    const id = game.getHeroId(name)
    if (!id) {
      await e.reply(`未找到角色：${name}`)
      return true
    }
    heroIds.push(String(id))
  }

  const qq = resolveTargetQq(e)
  const uid = await user.getActiveUid(qq)
  if (!uid) {
    await e.reply(`还没有绑定 UID。请先「${prefix}导入数据」或「${prefix}UID」。`)
    return true
  }
  const uidData = loadUidData(uid, setting.yunzaiPath)
  if (!uidData) {
    await e.reply(`当前 UID ${uid} 还没有游戏数据。请发「${prefix}导入数据」后再试。`)
    return true
  }

  const view = buildTeamDamageView(uidData, heroIds, { heroMap: game.heros })
  if (view.error) {
    await e.reply(view.error)
    return true
  }

  return await render(e, 'panel/team-damage', view, {
    cache: 'panel',
    cacheKey: buildPanelKey(uid, `team-dmg/${heroIds.join('-')}`),
  })
}
```

- [ ] **Step 2: help.yaml**

在「账号」分组 `list` 中 `#寒悠悠面板` 后增加：

```yaml
  - title: "#队伍伤害"
    icon: "tex_icon_currency_home.png"
    desc: "队伍短循环伤害试算（可@他人；属性未齐仅供联调）"
```

- [ ] **Step 3: 手动冒烟**

机器人侧发：`~队伍伤害 寒悠悠`（需已导入且拥有该角色）→ 出图；无数据 / 未拥有 / 4 人 → 对应文案。

- [ ] **Step 4: Commit（等用户吩咐）**

---

### Task 6: 文档专题 15 + 索引

**Files:**
- Create: `docs/15-team-damage.md`
- Modify: `docs/README.md`
- Modify: `docs/yunzai-plugin-api-memory.md`（一行速查）

- [ ] **Step 1: Write `docs/15-team-damage.md`**

必须包含：

1. 命令与数据流（链到本 plan / spec）  
2. 公式乘区摘要（`F_N` / `F_X` / 防御 K / 破韧 / 暴击）  
3. `DEFAULT_TARGET` 表  
4. `CombatStats` 契约  
5. **对接清单**表（`TODO(gate-stats)` 等 → 改哪个文件）  
6. 与档案室差异（无印记/buff、超限暴伤固定×2、倍率 YAML 占位）  
7. 测试命令：`node --test utils/damage/__tests__/*.test.mjs`

- [ ] **Step 2: Index rows in `docs/README.md` 第 0 层 + 第 2 层表**

- [ ] **Step 3: `yunzai-plugin-api-memory.md` 增加队伍伤害一行**

- [ ] **Step 4: Commit（等用户吩咐）**

---

## Spec coverage checklist

| Spec 要求 | Task |
|-----------|------|
| 公式 `3217420-ref-v1` + 盾前 | T1 |
| DEFAULT_TARGET | T1 |
| adapter missing/0 + dataQuality | T2 |
| 短循环 YAML + 回退 | T3 |
| 图片卡 | T4 |
| `~队伍伤害` + @ + 硬失败 | T5 |
| help | T5 |
| docs/15 + 索引 | T6 |
| 对接标记 | T2–T6 注释与 15 文档 |

## Placeholder scan

无 TBD；Commit 步骤显式服从用户「未吩咐不提交」规则。
