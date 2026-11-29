# 角色抽卡记录分析（`~抽卡记录` / `~导入抽卡`）

> 规格全文：[2026-11-30-gacha-record-design.md](./superpowers/specs/2026-11-30-gacha-record-design.md)  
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
- **数据来源**：用户发送 `format: "yoyo-data"` 的 JSON（含 `account` / `characters` / `items` / `gacha`），不另起 HTTP 上传服务。

## 2. 两级存储与数据契约

| 层级 | 路径 | 说明 |
|---|---|---|
| `QQ → UID` | `${yunzaiPath}/data/yoyo-plugin/data/user/<qq>/info.yaml` | 复用 `utils/user.js`，统一字符串 UID |
| `UID → 整包账号` | `${yunzaiPath}/data/yoyo-plugin/data/uid/<uid>/data.json` | `yoyo-data`：`account` + `characters` + `items` + `gacha`；抽卡增量合并去重 |

- **去重主键**：`${record_id}_${reward_index ?? 0}`
- **重放排序**：`gacha_time_raw` 升序 → `record_id` 升序 → `reward_index` 升序
- **自动绑定**：导入时用 `account.player_id` 绑定并切换为当前 QQ 活跃 UID；`characters` / `items` 随整包覆盖写入 UID 目录

## 3. 指令一览

| 指令（支持别名） | 模块 | 行为 |
|---|---|---|
| `~抽卡记录` / `~角色抽卡记录` / `~抽卡分析` / `~抽卡统计` | `apps/gacha.js` | 读 UID 下 `data.json` 的 `gacha` 渲染分析图 |
| `~导入抽卡` / `~绑定抽卡` / `~更新抽卡` / `~上传抽卡` | `apps/gacha.js` | 解析 `yoyo-data`，写入 `data/uid/<uid>/data.json` |
| `~绑定UID` / `~解绑UID` / `~UID` | `apps/account.js` | UID 绑定管理 |

## 4. 配置项

| 键 | 默认 | 说明 |
|---|---|---|
| `gachaDownloadUrl` | `""` | 导出工具下载地址；留空显示「待补充」 |

## 5. 关键代码与单测

- `utils/gacha.js`：`parseYoyoData` / `loadUidData` / `saveUidData` / `analyzeCharacterGacha`
- `apps/gacha.js`：导入与展示入口
- 单测：`node --test utils/__tests__/gacha.test.mjs`
