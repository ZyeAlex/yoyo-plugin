# 悠悠助手 （ yoyo-plugin ）

*云崽 QQ 机器人的「蓝色星原：旅谣」插件*

  


![Dynamic JSON Badge](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fgitee.com%2Fyoyo-plugin%2Fyoyo-plugin%2Fraw%2Fmaster%2Fpackage.json&query=%24.version&label=最新版本)
![](https://img.shields.io/badge/插件交流群-991709221-blue)
![](https://gitee.com/yoyo-plugin/yoyo-plugin/badge/star.svg)

![](https://api.moedog.org/count/@ZyeAlex:yoyo-plugin?theme=asoul)

---

## 简介

`yoyo-plugin` 用于在 Yunzai 机器人中查询《蓝色星原：旅谣》图鉴、角色信息、账号抽卡记录与部分娱乐功能。数据主要来自 [BWIKI](https://wiki.biligame.com/ap/)，支持本地缓存与图鉴渲染缓存；账号数据可通过 `yoyo-gate` 采集后自动上传。

安装后发送 `悠悠帮助` 或 `#帮助` 可查看完整指令列表（默认前缀以配置为准，下文用 `#` 占位）。

---

## 功能概览

### 账号与抽卡记录

| 功能 | 示例指令 | 说明 |
|------|----------|------|
| 导入数据 | `#导入数据` | 回复 `yoyo-data` JSON 手动导入；也可先发帮助拿采集工具 |
| 导入数据帮助 | `#导入数据帮助` / `#导入帮助` / `#抽卡帮助` / `#抽卡记录帮助` | 下发 `yoyo-gate.exe` + 采集说明；采集完成后自动上传 |
| 面板 | `#面板` / `#更新面板` | 待开发 |
| 抽卡记录 | `#抽卡记录` | 角色池 + 灵子池分析图；无数据时引导导入 |
| UID 绑定 | `#绑定UID` / `#UID` | 绑定、查看、切换账号 |

采集工具由插件 **纯 Node 打包**（`gate/` 预编译 stub + 注入上传地址/Token），不依赖 Python。详见 [docs/13-gacha-record.md](./docs/13-gacha-record.md)、[gate/README.md](./gate/README.md)。

### 图鉴（BWIKI 数据）

| 功能 | 示例指令 | 说明 |
|------|----------|------|
| 角色图鉴 | `#角色图鉴` / `#寒悠悠图鉴` | 列表 + 单角色详情（技能、星赐、语音等） |
| 奇波图鉴 | `#奇波图鉴` | 列表 + 单奇波详情 |
| 灵子图鉴 | `#灵子图鉴` / `#汁石就是力量图鉴` | 列表 + 单灵子详情 |
| 专属灵子 | `#诺诺专武` / `#诺诺专属灵子` | 按角色查询关联灵子 |
| 物品图鉴 | `#物品图鉴` / `#物品图鉴2` | 分页展示，每页 300 个 |
| 装备图鉴 | `#装备图鉴` | 装备列表 |
| 套装图鉴 | `#套装图鉴` | 套装效果与组成装备 |
| 更新数据 | `#更新图鉴数据` / `#更新角色数据` 等 | 从 Wiki 拉取并刷新缓存 |

### 角色与图片

| 功能 | 示例指令 | 说明 |
|------|----------|------|
| 角色别名 | `#寒悠悠设置别名XX` | 支持用别名触发指令 |
| 角色图片 | `#寒悠悠图片` | 随机图片，需配置图片资源 |
| 图片管理 | `#上传寒悠悠图片` / `#寒悠悠图片列表` | 引用消息上传或管理 |
| 角色攻略 | `#寒悠悠攻略` | 读取本地/挂载目录中的攻略图 |

### 娱乐

| 功能 | 示例指令 | 说明 |
|------|----------|------|
| 签到 | `#签到` | 每日签到 |
| 模拟抽卡 | `#抽卡` | 娱乐用模拟抽卡 |

### 插件管理

| 功能 | 示例指令 | 说明 |
|------|----------|------|
| 登录 | `#悠悠登录` | 打开配置 Web 面板 |
| 插件更新 | `#悠悠更新` | 更新插件本体 |
| 清理数据 | `#清除无效数据` | 清理退群用户等脏数据 |

> 具体指令以 `悠悠帮助` 为准；帮助页「账号」分组在图鉴之前。

---

## 开发说明

- **开发记忆库**：[docs/README.md](./docs/README.md) — Wiki / UI / Guoba / **Chat Brain 主线与记忆层** 等专题（给 AI 渐进阅读）
- **模块 API 速查**：[插件开发API说明.md](./插件开发API说明.md)
- **插件交流群**：[991709221](https://qm.qq.com/q/Mk3jyhIqSm)
- **游戏交流群**：[点击加群](https://qm.qq.com/q/CwZDY3kUtc)

提交代码请在 fork 本仓库后修改、自测，再提交 Pull Request。

---

## 安装方法

1. 确保已部署 Yunzai Bot。未安装时可参考 [LLBot](https://luckylillia.com/guide/getting-started) + [TRSS-Yunzai](https://gitee.com/TimeRainStarSky/Yunzai)。
2. 在 Yunzai 根目录执行（推荐使用 gitee）：
   ```shell
    git clone --depth=1 https://gitee.com/yoyo-plugin/yoyo-plugin.git ./plugins/yoyo-plugin
   ```
3. 安装依赖：
   ```shell
    cd plugins/yoyo-plugin
    pnpm install
   ```
4. **（可选）** 安装图片库 [yoyo-image](https://gitee.com/yoyo-plugin/yoyo-image)，用于签到等娱乐功能的默认图片：
   ```shell
    git clone --depth=1 https://gitee.com/yoyo-plugin/yoyo-image.git ./plugins/yoyo-image
   ```

    也可自行上传角色图到 `yoyo-plugin/resources/img/hero/`，按角色名分文件夹存放。
5. 首次安装插件后，会从 [BWIKI](https://wiki.biligame.com/ap/) 同步图鉴数据并下载 UI 资源，过程在后台进行，请耐心等待完成后再使用图鉴指令。

---

## 群聊 Chat Brain（可选）

群聊后端为独立仓库 [yoyo-sauce](https://gitee.com/yoyo-plugin/yoyo-sauce)，**不随本插件提交**。主人发送 `#安装悠悠` 会克隆到 `plugins/yoyo-plugin/server/` 并安装依赖；也可用 `#启动悠悠` / `#停止悠悠` / `#卸载悠悠`。详见 [docs/07-chat-brain-mainline.md](./docs/07-chat-brain-mainline.md)。

---

## 插件配置

推荐使用配置面板（Yunzai 启动后发送 `#悠悠登录` 获取地址）、[锅巴插件 (guoba-plugin)](https://gitee.com/guoba-yunzai/guoba-plugin)，或直接编辑 `config/config.yaml`。

---

## 贡献者

感谢以下贡献者对本项目做出的贡献

![](https://gitee.com/ZyeAlex.png "ZyeAlex")

[查看全部贡献者 →](https://gitee.com/yoyo-plugin/yoyo-plugin/contributors)
