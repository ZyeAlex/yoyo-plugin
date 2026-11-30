# yoyo-gate 单文件打包 + 自动上传

运行时打包走 **纯 Node**（`utils/gate-pack.js`），不需要 Python / MinGW。

## 目录约定

| 路径 | 是否提交 | 说明 |
|------|------|------|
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
import { packGateExe } from './utils/gate-pack.js'
packGateExe({ server: 'http://host:2536/yoyo/gate/collect', token: '…' })
```

日常发 `~抽卡帮助` / `~下载抽卡工具` 即可。

### 仅当要改启动器 / 图标时

图标来自 `resources/common/theme/logo_c.png`，嵌进 **stub**（不是每次 Node 打包再嵌）。
需要本机有 MinGW：

```bash
node gate/rebuild-launcher.mjs
```

日常发工具仍只需 Node，不跑上面命令。
