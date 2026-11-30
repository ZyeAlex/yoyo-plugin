/**
 * 专属采集器下载票据：半小时有效，避免群临时会话传大文件失败
 */
import crypto from 'node:crypto'
import fs from 'node:fs'

const TTL_MS = 30 * 60 * 1000

/** @type {Map<string, { filePath: string, qq: string, expires: number }>} */
const tickets = new Map()

function prune(now = Date.now()) {
  for (const [token, rec] of tickets) {
    if (!rec || rec.expires <= now) tickets.delete(token)
  }
}

/**
 * @param {{ filePath: string, qq?: string|number }} opts
 * @returns {string} token
 */
export function issueDownloadTicket({ filePath, qq = '' } = {}) {
  prune()
  const abs = String(filePath || '').trim()
  if (!abs || !fs.existsSync(abs)) {
    throw new Error('download file missing')
  }
  const token = crypto.randomBytes(16).toString('hex')
  tickets.set(token, {
    filePath: abs,
    qq: String(qq || '').trim(),
    expires: Date.now() + TTL_MS,
  })
  return token
}

/**
 * 校验票据（不一次性作废，半小时内可重试下载）
 * @param {string} token
 * @returns {{ filePath: string, qq: string, expires: number } | null}
 */
export function peekDownloadTicket(token) {
  prune()
  const key = String(token || '').trim()
  if (!key) return null
  const rec = tickets.get(key)
  if (!rec) return null
  if (rec.expires <= Date.now()) {
    tickets.delete(key)
    return null
  }
  if (!fs.existsSync(rec.filePath)) {
    tickets.delete(key)
    return null
  }
  return rec
}
