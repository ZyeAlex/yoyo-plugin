/** 采集端无物品表时 name 恒为 id 字符串；视为未提供 */
export function isMissingDisplayName(name, id) {
  const s = String(name ?? '').trim()
  if (!s) return true
  if (id != null && s === String(id)) return true
  return /^\d+$/.test(s)
}

/** 按候选顺序取第一个有效展示名（通常 Wiki 优先） */
export function pickDisplayName(id, ...candidates) {
  for (const c of candidates) {
    if (!isMissingDisplayName(c, id)) return String(c).trim()
  }
  return id != null && String(id) !== '' ? String(id) : '未知'
}
