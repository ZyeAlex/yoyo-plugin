/**
 * 薄层 QQ 上下文：只读缓存 self_role + masters，不阻塞热路径。
 */
import { listMasters, peekSelfRole, warmSelfRole } from '../../utils/chat/qq-bridge.js'

/**
 * @param {any} e
 * @returns {{ self_role: string, masters: string[] }}
 */
export function buildQqThinContext(e) {
  const groupId = String(e?.group_id || '').trim()
  const botId = String(e?.self_id || '').trim()
  const masters = listMasters()
  let selfRole = ''
  if (groupId && botId) {
    const cached = peekSelfRole(botId, groupId)
    if (cached?.role) {
      selfRole = String(cached.role)
    } else {
      warmSelfRole(botId, groupId)
    }
  }
  return { self_role: selfRole, masters }
}
