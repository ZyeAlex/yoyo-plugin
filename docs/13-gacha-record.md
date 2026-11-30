# 角色 / 灵子抽卡记录（`~抽卡记录` / `~抽卡帮助` / `~导入抽卡`）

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
- **兜底**：用户发 JSON，引用后 `~导入抽卡`。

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
| `~抽卡记录` | 渲染分析图；无 UID / 无数据时发帮助合集 |
| `~抽卡帮助` | 对齐 gate 三步向导的帮助 + 附带打包好的 exe |
| `~下载抽卡工具` | 同步上传配置、打包并发送 `yoyo-gate.exe` |
| `~导入抽卡` | 引用 `yoyo-data` JSON 手动导入 |
| `~绑定UID` | 绑定成功后附带抽卡帮助 |

## 4. Gate 打包与自动上传

### 4.1 目录

| 路径 | 是否提交 | 说明 |
|---|---|---|
| `gate/build/.env` | ✅ 模板 | `YOYO_GATE_SERVER` / `TOKEN` 留空 |
| `gate/build/yoyo-gate-inner.exe` | ✅ | 采集程序 |
| `gate/launcher/`、`gate/pack.py` | ✅ | 启动器源码与打包脚本 |
| `yoyo-gate.exe`、`gate/yoyo-gate.exe` | ❌ 产物 | 打进 SERVER/TOKEN 的分发文件 |
| `gate/.pack-stamp` | ❌ | 上次注入的地址/Token，用于判断是否重打包 |

### 4.2 注入规则（不改模板 `.env`）

机器人发工具前：

1. 读配置 `chatGateUploadToken`（空则自动生成写入 `config/config.yaml`）
2. 解析上传 URL（`chatGateUploadUrl` 或面板公网/内网基址 + `/yoyo/gate/collect`）
3. 调用：

```bash
python3 gate/pack.py --server 'http://host:2536/yoyo/gate/collect' --token '…'
```

只改产物内嵌的 `.env` 字节，**磁盘上的 `gate/build/.env` 保持可提交模板**。

### 4.3 上传接口

```
POST /yoyo/gate/collect
Authorization: Bearer {chatGateUploadToken}
Content-Type: application/json

{ ...yoyo-data 整包... }
```

- HTTP 2xx = 成功，落盘 `data/uid/<player_id>/data.json`
- 挂载于 Yunzai HTTP `:2536` 的 `/yoyo` 面板路由（见 `utils/web-panel.js`）

### 4.4 帮助文案（对齐 gate UI 三步）

1. **准备（游戏启动前）**：关游戏、开官方启动器、运行工具点「开始采集」
2. **采集**：进游戏打开「观测记录」翻到底，等自动完成并上传
3. **完成**：成功后 `~抽卡记录`；失败可「手动下载」再 `~导入抽卡`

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
- `gate/pack.py`：MinGW 交叉编译 launcher + 注入打包
- 单测：`node --test utils/__tests__/gacha.test.mjs utils/__tests__/gate-collect.test.mjs`
