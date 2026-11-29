# 角色抽卡记录分析（`~抽卡记录` / `~导入抽卡`）

> 规格全文：[2026-11-30-gacha-record-design.md](./superpowers/specs/2026-11-30-gacha-record-design.md)（**MVP 已实现**）  
> 命令与插件封装：[01-yunzai-access-and-api-cookbook.md](./01-yunzai-access-and-api-cookbook.md)  
> 渲染与样式约定：[05-render-ui-styles.md](./05-render-ui-styles.md)

## 1. 范围与定位

- **仅统计角色卡池**，暂不统计武器/灵子池：
  | `category` | 展示名称 | 游戏池名 | 保底 | 欧 / 平 / 非 | `小欧` 阈值 |
  |---|---|---|---|---|---|
  | `1` | 限定角色池 | 弦定观测 | 90 | `≤45` / `46~69` / `≥70` | `≤30` |
  | `9` | 常驻角色池 | 角色常驻 | 90 | `≤45` / `46~69` / `≥70` | `≤30` |
  | `8` | 新手池 | 新手观测 | 30 | `≤15` / `16~24` / `≥25` | `≤15` |
- 过滤 `category = 2`（羁点观测）与 `category = 10`（灵子常驻）；但**角色池内抽出的 3★/4★ 灵子（`item_type = 9`）正常计入该角色池的总抽数与已垫保底**。
- **数据来源**：仅支持用户通过 QQ 群/私聊发送或回复 `gacha.json`（`format: "yoyo-gacha"`, `schema_version: 1`）导入，不另起 HTTP 上传服务。

## 2. 两级存储与数据契约

| 层级 | 路径 | 说明 |
|---|---|---|
| `QQ → UID` | `${yunzaiPath}/data/yoyo-plugin/data/user/<qq>/info.yaml` | 复用 `utils/user.js`，统一字符串 UID，记录 `uids` 与 `active` |
| `UID → 抽卡记录` | `${yunzaiPath}/data/yoyo-plugin/data/gacha/<uid>.json` | 由 `utils/gacha.js` 按 UID 读写，增量合并去重 |

- **去重主键**：`${record_id}_${reward_index ?? 0}`（支持十连单 `record_id` 多条奖励）。
- **重放排序**：`gacha_time_raw` 升序 → `record_id` 升序（大整数按位长+字典序）→ `reward_index` 升序。
- **自动绑定**：导入 `gacha.json` 时若包含 `player_id`，自动绑定并切换为当前 QQ 的活跃 UID。

## 3. 指令一览

| 指令（支持别名） | 模块 | 行为 |
|---|---|---|
| `~抽卡记录` / `~角色抽卡记录` / `~抽卡分析` / `~抽卡统计` | `apps/gacha.js` | 检查 `QQ → UID → <uid>.json`；未绑定或无数据时回复绑定引导与工具下载链接；有数据时渲染暗夜星空金分析图 |
| `~导入抽卡` / `~绑定抽卡` / `~更新抽卡` / `~上传抽卡` | `apps/gacha.js` | 从当前消息或引用消息读取 `gacha.json`（兼容 ICQQ / NapCat / Lagrange / OneBot v11），增量合并并回复导入统计 |
| `~绑定UID <UID>` / `~解绑UID <UID/序号>` / `~UID [UID/序号]` | `apps/account.js` | 仅保留 UID 绑定/查看/切换/解绑（UID 支持 `1~15` 位数字）；原 `#面板` 已移除 |

## 4. 配置项（`config/default.yaml`）

| 键 | 默认 | 说明 |
|---|---|---|
| `gachaDownloadUrl` | `""` | 抽卡记录导出工具下载地址；留空时未绑定引导显示 `（待补充）` |

## 5. 渲染与 UI 说明

- 模板：`resources/gacha/index.html` + `resources/gacha/index.css`（宽度 `830px`，暗夜星空蓝 + 金色渐变主题）。
- `utils/render.js` 已将 `'gacha/index'` 加入自管背景白名单（`bgImg = ''`），避免默认奇波浅色底图覆盖暗色主题。
- 结构分两段：
  1. **顶部总览卡**：UID/昵称、欧非称号、最欧高亮、成就徽标（`十连N金`/`一往情深`/`新手福星`/`欧气爆棚`/`首金蓄力中`）、圆形金框最新五星头像、核心三项大数字、3 栏角色池均抽、五星角色汇总网格（含 `×N` 角标）。
  2. **分池进度区**：按 `限定角色池 → 常驻角色池 → 新手池` 仅展示有记录的卡池；首行为 `?` + `已垫 N 抽`，下方按最新出金倒序展示角色头像 + 绿（欧）/黄（平）/红（非）斜纹进度条与 `小欧` 标签。
- **0 金兼容**：均抽显示 `—`，最新五星显示 `?` 占位圆环，五星汇总显示空态引导，分池仍正常显示 `已垫 N 抽`。
- **头像兜底**：`{{pluResPath}}/UI/{{headIcon}}` 加载失败时自动回退至 `{{pluResPath}}/common/hero/icon.png`。

## 6. 关键代码与单测

- `utils/gacha.js`：纯函数解析/去重/持久化/统计分析与未绑定引导（不强依赖 `#setting` 启动，可直接单测）
- `utils/user.js`：`getActiveUid(qq)` 与 UID 字符串标准化/边界保护
- `apps/account.js`：精简版 UID 绑定管理
- `apps/gacha.js`：`~抽卡记录` 与 `~导入抽卡` 入口（含多协议端文件读取兼容）
- `utils/render.js`：`gacha/index` 无底图白名单
- `resources/gacha/index.html`、`resources/gacha/index.css`：抽卡分析图模板与样式
- 单测：`node --test utils/__tests__/gacha.test.mjs`

## 7. 非目标（后续按需扩展）

- 武器/灵子池统计（`category = 2 / 10`）
- HTTP 网页直传接口或游戏内自动抓包
- 全服欧非排行榜与 SQLite 入库
