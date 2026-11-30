# yoyo-gate 单文件打包 + 自动上传

运行时打包走 **纯 Node**（`gate/pack.js`），不需要 Python / MinGW。

## 目录约定

| 路径 | 是否提交 | 说明 |
|------|------|------|
| `pack.js` | ✅ | 纯 Node 注入打包 |
| `collect.js` | ✅ | `POST /yoyo/gate/collect` 收包落盘 |
| `build/yoyo-gate-inner.exe` | ✅ | 采集程序 |
| `build/.env` | ✅ 模板 | `SERVER`/`TOKEN` 留空 |
| `launcher/yoyo_gate_launcher.c` | ✅ | 启动器源码（仅改 stub 时需要） |
| `launcher/yoyo_gate_launcher.exe` | ✅ stub | 预编译启动器，打包直接用 |
| `yoyo-gate.exe` / `../yoyo-gate.exe` | ❌ | 注入后的分发产物 |

## 远端上传

```
POST /yoyo/gate/collect
Authorization: Bearer {chatGateUploadToken}
```

发工具前由机器人把地址/Token **只注入产物**，不改 `build/.env`。

## 手动打包（可选）

在 Yunzai 插件目录、已能 `import` 插件模块的环境下，或直接：

```js
import { packGateExe } from './gate/pack.js'
packGateExe({ server: 'http://host:2536/yoyo/gate/collect', token: '…' })
```

日常发 `~导入数据` / `~抽卡帮助` 即可。

### 仅当要改启动器 / 图标 / 管理员清单时

- 图标：`resources/common/theme/logo_c.png`
- 清单：`launcher/yoyo_gate_launcher.manifest`（`requireAdministrator`，双击即 UAC）
- 都嵌进 **stub**，日常 Node 打包不再处理

```bash
node gate/rebuild-launcher.mjs
```
