# 角色 / 灵子抽卡记录（`~导入数据` / `~抽卡记录`）

> 规格原文（早期）：[2026-11-30-gacha-record-design.md](./superpowers/specs/2026-11-30-gacha-record-design.md)  
> Gate 打包说明：[../gate/README.md](../gate/README.md)

## 1. 范围与定位

展示**角色池 + 灵子池**：

| `category` | 展示名称 | 保底 | 面板 |
|---|---|---|---|
| `1` | 限定角色池 | 90 | 展示 |
| `2` | 限定灵子池 | 80 | 展示 |
| `9` | 常驻角色池 | 90 | 展示 |
| `10` | 常驻灵子池 | 80 | 展示 |
| `8` | 新手池 | 30 | 不展示 |

- **数据来源**：`yoyo-gate.exe` 采集完成后自动 `POST /yoyo/gate/collect` 上传 `yoyo-data` 整包（`schema_version: 2`）。

## 2. 两级存储

| 层级 | 路径 | 说明 |
|---|---|---|
| `QQ → UID` | `data/yoyo-plugin/data/user/<qq>/info.yaml` | `utils/user.js` |
| `UID → 整包` | `data/yoyo-plugin/data/uid/<uid>/data.json` | `account` + `characters` + `items` + `equipment` + `gacha` |

- 自动上传时用 `account.uid` 绑定并切换活跃 UID
- `gacha` 增量合并主键：`(record_id, reward_index)`；`reward_index` 从 **1** 开始（1=本条最先抽）
- 已存在的键默认保留旧值；仅 `item_id` / `category` 冲突时覆盖
- `account` / `characters` / `items` / `equipment`：以本次快照整包替换
- 观测行不带名字/星级；分析时用 Wiki 按 `item_id` 回填
- 排序：`gacha_time_raw ASC, reward_index ASC`（同十连时间相同，只靠发号）

## 3. 指令

| 指令 | 行为 |
|---|---|
| `~导入数据` / `~导入数据帮助` / `~导入帮助` / `~抽卡帮助` | 下发采集器 + 两步：采集 → `~更新面板` / `~抽卡记录` |
| `~面板` / `~更新面板` | 待开发占位 |
| `~抽卡记录` | 渲染分析图；无 UID / 无数据时提示去「导入数据」 |
| `~UID` | 查看 / 切换当前账号 |

## 4. Gate 打包与自动上传

### 4.1 目录

| 路径 | 是否提交 | 说明 |
|---|---|---|
| `gate/build/.env` | ✅ 模板 | `YOYO_GATE_SERVER` / `TOKEN` 留空；`YOYO_GATE_VERSION` 由 yoyo-gate 写入 |
| `gate/build/yoyo-gate-inner.exe` | ✅ | 采集程序 |
| `gate/launcher/*.c` + `yoyo_gate_launcher.exe` | ✅ | 启动器源码与预编译 stub（打包不需 Python/MinGW） |
| `gate/packed/yoyo-gate-v<版本>[-lan]-<qq>.exe` | ❌ 产物 | 按人现场打包；`?qq=` 写入上传地址，私聊下发 |
| `yoyo-gate-v<版本>[-lan].exe` | ❌ | 公共下载兜底（无 QQ） |

### 4.1.1 版本与唯一网络自动判定

版本号由 yoyo-gate 写在 `build/.env` 的 `YOYO_GATE_VERSION`，插件只读取：

- 产物名 `yoyo-gate-v0.99-beta.1[-<qq>].exe`
- `~导入数据` 与 `#悠悠登录` 统一通过 `resolvePrimaryPanelBase()` 选出**唯一可达基址**，只打包单个采集器、下发单条链接：
  1. 配置了 `yoyoPanelPublicUrl` → 直接采用自定义地址
  2. 公网 IP 经 `GET /yoyo/gate/probe` 一次性挑战自回环探测可达 → 采用外网地址
  3. 非公网（公网探测不通或无出口 IP） → 回退采用内网局域网地址

下载路由仍是 `/yoyo/download/yoyo-gate.exe`（旧链接不失效）；无票据时默认按唯一网络现场打包（亦兼容 `?net=lan` 手动指定内网）。

### 4.2 注入规则（不改模板 `.env`）

机器人发工具前：

1. 读配置 `yoyoGateUploadToken`（不在默认配置里，首次打包自动生成并写入 `config/config.yaml`）
2. 按唯一可达基址生成上传 URL（`yoyoPanelPublicUrl` → 公网可达 → 内网局域网 IP）
3. 调用纯 Node `packGateExe({ server, token })`（`gate/pack.js`）拼 SFX

只改产物内嵌的 `.env` 的 `YOYO_GATE_SERVER` / `YOYO_GATE_TOKEN`，**磁盘上的 `gate/build/.env` 保持可提交模板**（含 yoyo-gate 写入的 `YOYO_GATE_VERSION`）；运行时不需要 Python / MinGW。

### 4.3 上传接口

```
POST /yoyo/gate/collect
Authorization: Bearer {yoyoGateUploadToken}
Content-Type: application/json

{ ...yoyo-data 整包... }
```

- HTTP 2xx = 成功，落盘 `data/uid/<uid>/data.json`
- 挂载于 Yunzai HTTP `:2536` 的 `/yoyo` 面板路由（见 `utils/panel/web-panel.js`）

### 4.4 帮助文案（合并转发下发）

在当前会话直接以**合并转发消息**（`utils.makeForwardMsg`）发送，不再走群临时私聊（避免触发 QQ 风控），内含 3 条独立聊天记录：
1. 说明与专属声明（需用采集器查数据、仅供请求者 QQ 本人使用勿用他人采集器、链接半小时内有效、采集器可长期使用后续启动游戏前打开即可）
2. 专属下载链接（单独一条聊天记录，方便复制/点击）
3. 使用步骤与指令提示（`~更新面板` / `~抽卡记录`）

## 5. 配置项

| 键 | 默认 | 说明 |
|---|---|---|
| `yoyoPanelPublicUrl` | `""` | 外网访问地址（CF Tunnel / 反代 / 自定义域名）。配置后所有外网链接都用它，且不再探测公网 IP |

> `yoyoGateUploadToken` 不写在默认配置里，首次打包时自动生成随机值并写入 `config/config.yaml`，无需手动配置。

### 5.1 家用宽带 + CF Tunnel 部署

家用宽带没有固定公网 IP（或在 NAT 后），自动探测到的公网 IP 链接会失效。用 Cloudflare Tunnel 把域名映射到本机 `:2536` 后，只需配置：

```yaml
yoyoPanelPublicUrl: "https://yoyo.example.com"
```

之后以下全部自动改用该域名：

- `~导入数据` 的**外网下载链接**
- 采集器**外网包**的上传地址（`https://yoyo.example.com/yoyo/gate/collect`）
- `#悠悠登录` 的**外网登录地址**
- 面板启动日志里的地址

同时**不再探测/显示公网 IP**，避免下发已失效的地址。内网地址仍按局域网 IP 自动生成，不受影响。

> 关键细节：显式写了协议（`https://`）的地址按标准端口处理，不会补本地 `:2536`——CF Tunnel 会把 443 映射到本地端口。裸主机名（如 `192.168.1.10`）才会补端口。

### 5.2 ⚠️ 兼容模式（下个版本删除）

配置键从 `chat*` 改名为 `yoyo*`，旧键名暂时保留自动迁移，**下个正式版将移除**。

| 旧键名（兼容读取） | 新键名 | 迁移行为 |
|---|---|---|
| `chatGateUploadToken` | `yoyoGateUploadToken` | 读到旧键即写回新键并删除旧键 |
| `chatPanelPublicUrl` | `yoyoPanelPublicUrl` | 同上 |

**为什么需要兼容**：直接改名会导致旧 token 读不到，`ensureGateUploadToken()` 会生成新 token，而用户手上已下载的 `yoyo-gate.exe` 内嵌的仍是旧 token，**全部上传失败（401）**。

**迁移规则**：

- 旧键有值、新键为空 → 旧值写入新键，删除旧键，日志 `兼容模式：已把 X 迁移为 Y`
- 旧键、新键都有值 → 保留新键，删除旧键，日志 `检测到旧键与新键并存，已删除旧键`
- 只在读配置时触发，无需手动操作；迁移后写回 `config/config.yaml`

**迁移时机**：

- `yoyoGateUploadToken`：`ensureGateUploadToken()`（打包采集器时）／`getGateUploadToken()`（校验上传时，只读不写）
- `yoyoPanelPublicUrl`：`resolvePanelBaseUrls()`（任何生成地址的场景）

**TODO**：下个正式版删除 `gate/collect.js` 的 `LEGACY_TOKEN_KEY` 与 `migrateLegacyToken()`，以及 `utils/panel/panel-url.js` 的 `chatPanelPublicUrl` 分支。

（已废弃：`gachaDownloadUrl` 外链方式，改由本机打包下发。）

## 6. 关键代码与单测

- `utils/gacha/analyze.js`：data.json v2 解析 / 合并 / 落盘 / 角色+灵子分析（Wiki 回填名字星级）
- `utils/panel/panel-url.js`：地址解析（`yoyoPanelPublicUrl` > 云崽配置 > 公网探测 > 局域网）
- `utils/user.js`：`ensurePackedGachaTool` / `sendImportDataHelp`（外网 / 内网两套包）
- `gate/collect.js`：Token、外网/内网上传 URL 解析、`handleGateCollect`
- `gate/pack.js`：纯 Node 注入打包（预编译 `launcher/yoyo_gate_launcher.exe`），版本读 yoyo-gate 的 `YOYO_GATE_VERSION`
- 单测：`node --test utils/gacha/__tests__/analyze.test.mjs gate/__tests__/collect.test.mjs gate/__tests__/pack.test.mjs utils/panel/__tests__/*.mjs`

## 7. 抽卡记录 UI（星轨观测手札）

- 模板：`resources/gacha/index.html`；样式：`resources/gacha/index.css`，沿用 830px 画板与 `resources/common/layout.html`。
- 使用浅蓝背景、星环总览、角色 / 灵子汇总与各池出金轨迹；装饰直接复用 `resources/gacha/ui/` 和 `resources/common/theme/` 中已有素材。
- 保留 `analyzeCharacterGacha` 的角色 / 灵子分池字段与空状态。只调整展示，不改变导入、头像解析、统计和保底计算。
- 角色头像优先使用 `tex_icon_hero_m_<itemId>.png`；加载失败依次尝试解析后的 `headIcon`、`tex_icon_hero_get_<itemId>.png` 和默认图。后端沿用上游的 Wiki 大头图及本地资源存在性检查。
- 样式更新后重新发送抽卡记录指令即可生效。验收需覆盖无五星、角色 / 灵子满载、缺失头像以及长昵称 / 长角色名。
