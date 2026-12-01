# yoyo-gate 单文件打包 + 自动上传

运行时打包走 **纯 Node**（`gate/pack.js`），不需要 Python / MinGW。

## 版本

版本号由 **yoyo-gate 自己写在 `build/.env` 的 `YOYO_GATE_VERSION`**，插件只读取，不生成、不覆盖：

| 位置 | 表现 |
|------|------|
| 产物文件名 | `yoyo-gate-v0.99-beta.1.exe`；按 QQ 打包为 `yoyo-gate-v0.99-beta.1-<qq>.exe` |
| 内嵌 `.env` | 原样保留 yoyo-gate 写入的 `YOYO_GATE_VERSION` |
| 日志 | `packed <path> v<版本> <net>` |

## 外网包 / 内网包

`~导入数据` 会打出**两个**采集器，只有注入的 `YOYO_GATE_SERVER` 不同：

| 包 | 文件名 | 上传地址来源 | 下发给用户的地址 |
|---|---|---|---|
| 外网包 | `yoyo-gate-v<版本>.exe` | `chatGateUploadUrl` → 自动探测公网 IP | 外网地址 |
| 内网包 | `yoyo-gate-v<版本>-lan.exe` | `chatGateUploadUrlLan` → 局域网 IP | 内网地址 |

发工具时两类地址分开发送，用户在内网就直接用内网那条（速度快、不绕公网）。

## 目录约定

| 路径 | 是否提交 | 说明 |
|------|------|------|
| `pack.js` | ✅ | 纯 Node 注入打包 |
| `collect.js` | ✅ | `POST /yoyo/gate/collect` 收包落盘；外网/内网上传地址解析 |
| `download-ticket.js` | ✅ | 半小时下载票据 |
| `build/yoyo-gate-inner.exe` | ✅ | 采集程序 |
| `build/.env` | ✅ 模板 | `SERVER`/`TOKEN` 留空；`YOYO_GATE_VERSION` 由 yoyo-gate 写入 |
| `launcher/yoyo_gate_launcher.c` | ✅ | 启动器源码（仅改 stub 时需要） |
| `launcher/yoyo_gate_launcher.exe` | ✅ stub | 预编译启动器，打包直接用 |
| `yoyo-gate.exe` / `yoyo-gate-v*.exe` | ❌ | 注入后的分发产物 |
| `packed/yoyo-gate-v*-<qq>.exe` | ❌ | 按人现场打包的缓存 |

## 远端上传

```
POST /yoyo/gate/collect
Authorization: Bearer {chatGateUploadToken}
```

发工具前由机器人把地址/Token **只注入产物**，不改 `build/.env`。

## 手动打包（可选）

```js
import { packGateExe, buildGateFileName } from './gate/pack.js'
// 外网包（默认）
packGateExe({ server: 'http://公网host:2536/yoyo/gate/collect', token: '…' })
// 内网包
packGateExe({ server: 'http://192.168.1.10:2536/yoyo/gate/collect', token: '…', net: 'lan' })
```

日常发 `~导入数据` / `~抽卡帮助` 即可。

### 仅当要改启动器 / 图标 / 管理员清单时

- 图标：`resources/common/theme/logo_c.png`
- 清单：`launcher/yoyo_gate_launcher.manifest`（`requireAdministrator`，双击即 UAC）
- 都嵌进 **stub**，日常 Node 打包不再处理

```bash
node gate/rebuild-launcher.mjs
```
