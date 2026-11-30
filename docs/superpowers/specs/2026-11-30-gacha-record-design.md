# 《蓝色星原：旅谣》角色抽卡记录功能设计（yoyo-plugin）

> 日期：2026-11-30  
> 目标：为 `yoyo-plugin` 实现 `~抽卡记录` 角色抽卡分析页面、QQ→UID 绑定精简改造，以及 UID 整包 `yoyo-data`（account/characters/items/gacha）存储与 QQ 文件导入能力。  
> **现状补充（同日后续迭代）**：已扩展灵子池展示；导出工具改为本机 `gate/` 打包下发，采集后自动 `POST /yoyo/gate/collect`；`gate/build/.env` 仅作可提交模板，SERVER/TOKEN 打包时注入产物。以 [13-gacha-record.md](../../13-gacha-record.md) 为准。

---

## 1. 范围与约束

- **仅角色池**：本阶段只统计和展示角色相关观测卡池，武器/灵子池暂不展示：
  - `category = 1`：限定角色池（弦定观测），90 抽保底
  - `category = 9`：常驻角色池（角色常驻 / 恒常观测），90 抽保底
  - `category = 8`：新手角色池（新手观测 / 始源观测），30 抽保底
  - 跳过 `category = 2`（羁点观测）与 `category = 10`（灵子常驻）。
  - 角色池内抽到的 3★/4★ 灵子照常计入该池总抽数与垫抽计数。
- **账号绑定范围**：`apps/account.js` 当前只保留 UID 绑定/解绑/查看/切换，暂不开放 `#面板` 等其它 UID 功能。
- **存储方式**：沿用插件现有文件存储（YAML + JSON），不引入额外数据库依赖。
- **下载链接**：在 `config/default.yaml` 中新增 `gachaDownloadUrl: ""`（默认留空），未绑定 UID 或未绑定抽卡记录时向用户展示引导文案与该链接占位。

---

## 2. 数据表与文件结构

全部存储在 Yunzai 插件数据根目录 `data/yoyo-plugin/`（通过 `setting.yunzaiPath + '/data/yoyo-plugin'` 定位）：

### 2.1 QQ → UID 绑定表

- 路径：`data/yoyo-plugin/data/user/<qq>/info.yaml`（复用 `utils/user.js`）
- 结构：
  ```yaml
  uids:
    - "1481802317"
  active: 0
  ```
- 修复与增强：
  - `apps/account.js` 绑定 UID 正则放宽至 `[0-9]{1,15}`（兼容 10–11 位及以上游戏 UID）。
  - 未绑定任何 UID 时查看 `~UID` 友好提示，不抛空指针异常。
  - 提供辅助方法 `user.getActiveUid(qq)` 返回当前活跃 UID（无则返回 `null`）。

### 2.2 UID → 整包账号数据

- 路径：`data/yoyo-plugin/data/uid/<uid>/data.json`（不再使用独立 `data/gacha/`）
- 输入 / 落盘格式为导出工具整包（`format: "yoyo-data"`）：
  ```json
  {
    "format": "yoyo-data",
    "schema_version": 1,
    "resource_version": "2302423",
    "account": {
      "player_id": 1481802317,
      "nickname": "子叶",
      "level": 5,
      "created_ts": 1795974319,
      "last_login_ts": 1795974444
    },
    "characters": [],
    "items": [],
    "gacha": [
      {
        "record_id": "123377587750174998",
        "pool_id": 9001,
        "pool_name": "角色常驻",
        "category": 9,
        "category_name": "角色常驻",
        "item_id": 102001,
        "item_type": 1,
        "item_name": "莉莉",
        "rarity_raw": 3,
        "stars": 4,
        "reward_index": 0,
        "gacha_time_raw": 1795951683,
        "time": "2026-11-29T19:28:03+08:00",
        "verified": true
      }
    ]
  }
  ```
- 增量合并与去重：
  - 单抽唯一键：`${record.record_id}_${record.reward_index ?? 0}`。
  - 合并时按 `gacha_time_raw` 升序、同时间按 `record_id` 字典序、再按 `reward_index` 升序排列，保证十连顺序稳定。

---

## 3. 指令设计与交互流程

指令前缀沿用 `setting.rulePrefix`（支持 `~`、`～`、`#蓝原`、`#蓝色星原` 等）：

1. **`~抽卡记录`**（兼容 `~角色抽卡记录`、`~抽卡分析`）
   - 读取 `uid = await user.getActiveUid(qq)`：
     - 若无 UID：回复未绑定引导（`~绑定UID` + `~导入抽卡` + `gachaDownloadUrl`）。
   - 读取 `loadUidData(uid)` → `data/uid/<uid>/data.json`：
     - 若无文件或 `gacha.length === 0`：回复引导 + 下载链接占位。
   - 调用 `analyzeCharacterGacha(uidData)` 统计角色池，再 `render(e, 'gacha/index', viewData)`。

2. **`~导入抽卡` / `~绑定抽卡`**
   - 支持引用/附带 JSON 文件（兼容 NapCat / Lagrange / OneBot v11）。
   - 校验 `format === "yoyo-data"`，且含 `account.player_id` 与 `gacha` 数组；`characters` / `items` 一并写入 UID 目录。
   - UID 取自 `account.player_id`，自动 `user.bindUids`。
   - `gacha` 增量合并去重后落盘 `data/uid/<uid>/data.json`（`account`/`characters`/`items` 以本次导入覆盖）。
   - 回复导入摘要并提示 `~抽卡记录`。

3. **`~绑定UID <uid>` / `~解绑UID <uid或序号>` / `~UID [uid或序号]`**
   - 在 `apps/account.js` 中保留并修复边界问题；移除 `#面板` 规则。

---

## 4. 角色池统计算法（`utils/gacha.js`）

- 角色池定义：
  - `1`：`限定角色池`（原名 `弦定观测`，上限 90，欧 `<=45` / 平 `46–69` / 非 `>=70`，小欧 `<=30`）
  - `9`：`常驻角色池`（原名 `角色常驻`，上限 90，欧 `<=45` / 平 `46–69` / 非 `>=70`，小欧 `<=30`）
  - `8`：`新手池`（原名 `新手观测`，上限 30，欧 `<=15` / 平 `16–24` / 非 `>=25`，小欧 `<=15`）
- 按池分别按时间正序重放：
  - 每抽 `pity += 1`；
  - 遇到 `stars === 5` 时记录一次出金 `{ itemId, name, pity, time, poolName, isLimited, tier, isLucky, barPercent, icon }`，然后 `pity = 0`；
  - 重放结束后，剩余 `pity` 即为 `currentPity`（「已垫 X 抽」）。
  - 展示列表按**最新出金在上**倒序排列，与参考图2一致。
- 总体统计：
  - `totalPulls`：全部角色池总抽数
  - `fiveStarCount`：全部角色池 5★ 总数
  - `avgPity`：`fiveStarCount > 0 ? (sum(all5StarPity) / fiveStarCount).toFixed(1) : '—'`
  - `limitedFiveCount`（来自 `category === 1` 的 5★ 数）与 `standardFiveCount`（来自 `category === 8 || 9` 的 5★ 数）
  - `fiveStarSummary`：按角色聚合计数，按获取次数降序、再按首次获取倒序排列
  - `latestFiveStar`：时间最新的 5★ 角色（无 5★ 时为 `null`）
  - `luckTitle` / `luckSubtitle` / `highlightText` / `badges`：基于 `avgPity`、最低出金抽数、十连多金、新手池出金、单角色高命（>=3）等维度生成，0 金时给出友好鼓励文案。

---

## 5. 页面模板设计（`resources/gacha/index.html` & `index.css`）

- 在 `utils/render.js` 中将 `gacha/index` 加入页面自管背景白名单（`bgImg = ''`），使用深蓝紫星空主题底色（`#0f1221` / `#181c32`）与星虹金强调色（`#f6c963`）。
- 宽度 `830px`，单页长图包含：
  1. **档案概览卡片**：顶部 UID / 昵称 / 角色池标识；大号渐变金欧气评级 + 评语 + 高光记录 + 右侧圆形金框最新五星头像；总抽卡数 / 平均出金 / 五星总数；成就标签胶囊；3 列分池均金条（新手池出金 / 限定角色每金 / 常驻角色每金）。
  2. **五星角色总览卡片**：「共获得限定五星 X 个，常驻五星 Y 个」+ 头像网格（右上角数量角标；0 金时显示友好空状态提示）。
  3. **分池抽卡记录卡片**：按限定角色池 → 常驻角色池 → 新手池顺序渲染有记录的卡池；顶部 `共 X 抽 · Y 金` 与 `平均 Z`；首行 `?` + 绿竖条 + `已垫 N 抽`；下方依次展示每次出金头像与斜纹渐变横条（绿欧 / 黄平 / 红非 + `小欧` 徽标）；底部展示 `■ 欧 ■ 平 ■ 非` 图例。

---

## 6. 测试与验证

- 单元测试：`utils/__tests__/gacha.test.mjs`（使用 `node --test` 运行）：
  - `yoyo-data` JSON 校验与非法数据拒绝
  - 增量合并去重与十连顺序稳定性
  - 仅角色池过滤（排除 `category=2/10`，保留角色池内 3★/4★ 灵子计数）
  - 0 金（直接用 `C:\Desktop\yoyo-gate\data\gacha.json` 真实结构）、单金、多金、十连双金、新手池保底与欧气评级计算
  - `user.js` 绑定 / 解绑 / 切换 / 未绑定安全回退
- 页面验证：用本地脚本渲染 `resources/gacha/index.html`（分别测试真实 11 抽 0 金数据与多金展示数据）并检查最终渲染效果。
