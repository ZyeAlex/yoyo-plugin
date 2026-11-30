# 角色 / 灵子抽卡记录（`~导入数据帮助` / `~抽卡记录` / `~导入数据`）

> 规格原文（早期）：[2026-11-30-gacha-record-design.md](./superpowers/specs/2026-11-30-gacha-record-design.md)  
> Gate 打包说明：[../gate/README.md](../gate/README.md)

## 1. 范围与定位

展示**角色池 + 灵子池**：

| `category` | 展示名称 | 保底 |
|---|---|---|
| `1` | 限定角色池 | 90 |
| `9` | 常驻角色池 | 90 |
| `8` | 新手池 | 30 |
| `2` | 限定灵子池 | 80 |
| `10` | 常驻灵子池 | 80 |

- **数据来源（主路径）**：`yoyo-gate.exe` 采集完成后自动 `POST /yoyo/gate/collect` 上传 `yoyo-data` 整包。
- **兜底**：用户发 JSON，引用后 `~导入数据`。

## 2. 两级存储

| 层级 | 路径 | 说明 |
|---|---|---|
| `QQ → UID` | `data/yoyo-plugin/data/user/<qq>/info.yaml` | `utils/user.js` |
| `UID → 整包` | `data/yoyo-plugin/data/uid/<uid>/data.json` | `account` + `characters` + `items` + `gacha` |

- 去重主键：`${record_id}_${reward_index ?? 0}`
- 导入 / 自动上传时用 `account.player_id` 绑定并切换活跃 UID

## 3. 指令

| 指令 | 行为 |
|---|---|
| `~导入数据帮助` / `~导入帮助` / `~抽卡记录帮助` | 下发 exe + 两步：采集 → `~抽卡记录` |
| `~面板` / `~更新面板` | 待开发占位 |
| `~抽卡记录` | 渲染分析图；无 UID / 无数据时发帮助合集 |
| `~导入数据` | 引用 `yoyo-data` JSON 手动导入 |
| `~绑定UID` | 绑定成功后附带导入帮助 |

## 4. Gate 打包与自动上传

### 4.1 目录

| 路径 | 是否提交 | 说明 |
|---|---|---|
| `gate/build/.env` | ✅ 模板 | `YOYO_GATE_SERVER` / `TOKEN` 留空 |
| `gate/build/yoyo-gate-inner.exe` | ✅ | 采集程序 |
| `gate/launcher/*.c` + `yoyo_gate_launcher.exe` | ✅ | 启动器源码与预编译 stub（打包不需 Python/MinGW） |
| `yoyo-gate.exe`、`gate/yoyo-gate.exe` | ❌ 产物 | SFX：`[PE][env][inner][MAGIC16][pe_size]`，打进 SERVER/TOKEN |
| `gate/.pack-stamp` | ❌ | 上次注入的地址/Token，用于判断是否重打包 |

### 4.2 注入规则（不改模板 `.env`）

机器人发工具前：

1. 读配置 `chatGateUploadToken`（空则自动生成写入 `config/config.yaml`）
2. 解析上传 URL（`chatGateUploadUrl` 或面板公网/内网基址 + `/yoyo/gate/collect`）
3. 调用纯 Node `packGateExe({ server, token })`（`utils/gate-pack.js`）拼 SFX

只改产物内嵌的 `.env` 字节，**磁盘上的 `gate/build/.env` 保持可提交模板**；运行时不需要 Python / MinGW。

### 4.3 上传接口

```
POST /yoyo/gate/collect
Authorization: Bearer {chatGateUploadToken}
Content-Type: application/json

{ ...yoyo-data 整包... }
```

- HTTP 2xx = 成功，落盘 `data/uid/<player_id>/data.json`
- 挂载于 Yunzai HTTP `:2536` 的 `/yoyo` 面板路由（见 `utils/web-panel.js`）

### 4.4 帮助文案

合集仅两步：附带 `yoyo-gate.exe` → `1. 采集` → `2. ~抽卡记录`。细节以工具窗口为准。

## 5. 配置项

| 键 | 默认 | 说明 |
|---|---|---|
| `chatGateUploadToken` | `""` | 上传 Bearer；留空首次打包自动生成 |
| `chatGateUploadUrl` | `""` | 可选覆盖上传基址或完整 collect URL |

（已废弃：`gachaDownloadUrl` 外链方式，改由本机打包下发。）

## 6. 关键代码与单测

- `utils/gacha.js`：解析 / 落盘 / 角色+灵子分析
- `utils/gacha-tool.js`：`ensurePackedGachaTool` / `sendGachaHelp`
- `utils/gate-collect.js`：Token、URL、`handleGateCollect`
- `utils/gate-pack.js`：纯 Node 注入打包（预编译 `launcher/yoyo_gate_launcher.exe`）
- 单测：`node --test utils/__tests__/gacha.test.mjs utils/__tests__/gate-collect.test.mjs`

## 7. 抽卡记录 UI（星轨观测手札）

- 模板：`resources/gacha/index.html`；样式：`resources/gacha/index.css`，沿用 830px 画板与 `resources/common/layout.html`。
- 使用浅蓝背景、星环总览、角色 / 灵子汇总与各池出金轨迹；装饰直接复用 `resources/gacha/ui/` 和 `resources/common/theme/` 中已有素材。
- 保留 `analyzeCharacterGacha` 的角色 / 灵子分池字段与空状态。只调整展示，不改变导入、头像解析、统计和保底计算。
- 角色头像优先使用 `tex_icon_hero_m_<itemId>.png`；加载失败依次尝试解析后的 `headIcon`、`tex_icon_hero_get_<itemId>.png` 和默认图。后端沿用上游的 Wiki 大头图及本地资源存在性检查。
- 样式更新后重新发送抽卡记录指令即可生效。验收需覆盖无五星、角色 / 灵子满载、缺失头像以及长昵称 / 长角色名。
