# QQ 群动态：薄默认 / 按需加厚

日期：2026-11-20  
状态：Phase A 已落地（真群验收通过）  
范围：yoyo-plugin QQ 桥 + yoyo-sauce 主线 L1 查人工具面

## 1. 目标与非目标

### 目标

让闲聊脑在**不拖垮热路径**的前提下，按需知道本群身份与成员关系，能据实回答例如：

- 本群群主是谁
- 悠悠的主人是谁
- @某人 是不是管理
- @某人 认识他吗（结合本群成员卡 + 近期认识面）

原则：**通用查人工具**（`qq_who` / `qq_find`），不为单句定制专用工具。

### 非目标

- server 直连 OneBot / QQ
- 每轮全员进 prompt
- 默认开放跨群查询
- 本期真实禁言 / 踢人（仅 stub `policy_denied`）
- ReAct 深 agent 或常挂管理工具面

## 2. 分层

### 薄层（热路径）

每轮最多：

- 既有发言者头 / known_users
- 一行 `【自己·本群】角色=owner|admin|member`（旁路缓存；未命中可省略，不阻塞）
- 一行 `【主人】QQ=…`（来自 Yunzai `masterQQ`，过滤非数字）

禁止：全员名单、跨群列表、禁言/踢人写法、事件流水。

### L1 厚层（按需只读）

工具面默认关闭；门闩打开后才注入写法，模型声明后同步两段式回注（对齐 lookup）：

| 声明 | 作用 | 约束 |
|------|------|------|
| `qq_who` | 本群某人 / 群主 / 主人 | 单人短卡片，字段白名单 |
| `qq_find` | 昵称/QQ/角色词模糊搜 | TopK≤5 |
| `qq_groups` | 我加入的群（Phase B） | 仅显式门闩；默认不进闲聊门闩 |

### L2 厚层（管理，默认关）

- 薄层只暴露角色自知，不教管理法
- `qq_mute` / `qq_kick`：可解析；执行一律 `policy_denied`（本期）

## 3. L1 门闩

本群消息满足其一即打开本轮 L1 工具面：

- 文案含查人/身份意图（群主、管理、主人、认识、是谁、有没有、成员…）
- `@bot` 且明显问群元数据 / 某人身份
- 消息含 `@某人` 且伴随身份/认识类问法

未打开：system 无 QQ 工具块；乱写 `qq_who`/`qq_find` → **不调桥**（可 debug）。  
每轮 L1 成功调用上限默认 **1**。

## 4. 架构

```text
群消息 → 插件 buildPayload（薄：self_role / masters）
       → POST /api/chat
       → 主线：门闩？注入 L1 写法
       → 模型声明 qq_who/qq_find
       → server HTTP → 127.0.0.1:2536/yoyo/qq/*
       → 插件桥：roster TTL 缓存 / OneBot
       → 【工具结果】短 JSON 回注 → 第二段人设开口
```

| 层 | 职责 |
|----|------|
| 插件桥 `/yoyo/qq` | 仅本机；OneBot；roster/self 缓存 |
| server | 门闩、解析、回注、截断；不直连 QQ |
| 配置 | `chatQqDynamicsEnabled` 等；L2 默认关 |

### 桥 API（localhost）

- `GET /yoyo/qq/self?bot_id=&group_id=`
- `GET /yoyo/qq/member?bot_id=&group_id=&user_id=`
- `GET /yoyo/qq/find?bot_id=&group_id=&q=&limit=5`
- `GET /yoyo/qq/groups?bot_id=`（Phase B）
- `POST /yoyo/qq/invalidate`（Phase B：群成员变动失效）

缓存键：`group:{gid}:self_role`、`group:{gid}:roster`；TTL 默认 10min。

## 5. 验收（Phase A）

- A1：普通闲聊无 `qq_*` 工具块、无全员注入
- A2：缓存命中可见「我=…」一行；无禁言说明
- A3：门闩打开后 `qq_who`/`qq_find` 回注短卡片并可据实答
- A4：未开工具面写 `qq_*` → 不调桥
- A5：`qq_mute`/`qq_kick` → `policy_denied`
- A6：跨群查询默认不可用

### 真群验收句（须通用工具路径通过）

1. 悠悠当前的群主是谁  
2. 悠悠的主人是谁  
3. @xxx 悠悠他是管理吗  
4. @xxx 悠悠认识他吗  

## 6. 市面附录（摘要）

与 Discord 命令按权限隐藏、Hermes 按 intent 过滤 schema、AstrBot 列表上限、W1ndysBot roster TTL 一致；反例为 nonebot 群管工具常挂 LLM。
