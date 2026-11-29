/**
 * 是否应启动 outbox 轮询。
 * hold 防抖开口已通过 busy.tools 里的 speak/think 表达，勿再按 reason=hold 空转。
 */
export function shouldStartPendingPoller(data) {
  const tools = data?.busy?.tools
  if (Array.isArray(tools) && tools.length > 0) return true
  const reason = data?.reason
  return reason === 'tool_started' || reason === 'tool_running_listen'
}
