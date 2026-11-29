# QQ L2 群管：禁言 / 踢人可插拔

日期：2026-11-20  
状态：落地中  
前置：[2026-11-20-qq-dynamics-thin-thick-design.md](./2026-11-20-qq-dynamics-thin-thick-design.md)

## 1. 目标

在薄自知 + L1 查人之上，给悠悠可插拔的群管能力：

- 知道自己是管理时可看群规、评估氛围、警告/@、按规禁言或踢人
- 被动（有人 @ 执法）与主动（跟踪恶化后按规执行）
- 可按需加厚历史聊天记录再判断
- 禁言 / 踢人**独立开关与提示词**；不设踢人额外确认层级，按规则来

## 2. 插拔条件

总闸 `chatQqModerationEnabled` **且** `self_role ∈ {admin, owner}` 才注入管理能力提示。

| 能力 | 额外开关 | 工具 |
|------|----------|------|
| 警告 / @建议 | 总闸 | `qq_warn`（仅气泡，不调处罚 API） |
| 禁言 | `chatQqMuteEnabled` | `qq_mute` → 策略 → 桥 `set_group_ban` |
| 踢人 | `chatQqKickEnabled` | `qq_kick` → 策略 → 桥 `set_group_kick` |
| 历史加厚 | 总闸 + 执法门闩 | `qq_history` |

关开关或非管理：不注入对应写法；声明 → `policy_denied`。

## 3. 群规与标准

- 群规：群画像记忆（主人「记住：」/ extract `group_facts`）
- 全局默认标准文案（时长建议、冷却、白名单、每小时上限）可被群记忆覆盖
- **无群规文本时**：允许 warn；mute/kick 策略默认拒绝

## 4. 执行路径

LLM 声明 → `policy.py` 硬校验（开关、身份、白名单、主人/自己、角色不低于自己、冷却、群规存在、小时上限）→ 通过则插件桥写 OneBot → 【工具结果】回注。

主动跟踪：`data/memory/group/{gid}/moderation.json`；达线仍须声明再执行，不静默写 QQ。

## 5. 验收

- 总闸关：无管理工具块；mute/kick → denied
- 非管理 self_role：denied
- 开 mute、有群规、目标可罚：可执行禁言
- kick 独立开关；关 kick 时 mute 仍可用
- 警告可 @ 且不调 ban/kick
- 历史工具在执法门闩下可回注 transcript 切片

## 6. 非目标

面板群规编辑器、跨群拉黑、server 直连 OneBot。
