/**
 * 用户配置
 */
import setting from '#setting'

/** 账号目录 data/user/76239010/info.yaml
 *
 * uids: ['1481802317']
 * active: 0
 */

function normalizeInfo(info) {
  const safe = info && typeof info === 'object' ? { ...info } : {}
  safe.uids = Array.isArray(safe.uids) ? safe.uids.map(v => String(v).trim()).filter(Boolean) : []
  if (safe.uids.length === 0) {
    delete safe.active
  } else if (!Number.isInteger(safe.active) || safe.active < 0 || safe.active >= safe.uids.length) {
    safe.active = 0
  }
  return safe
}

function resolveUidIndex(uids, uidOrIndex) {
  const key = String(uidOrIndex ?? '').trim()
  if (!key) return -1
  // 先精确匹配 UID
  const exactIdx = uids.indexOf(key)
  if (exactIdx > -1) return exactIdx
  // 再按序号匹配（兼容 0-based 与 1-based：优先 1..length 若数字较小）
  if (/^\d+$/.test(key) && key.length < 8) {
    const num = Number(key)
    if (num >= 1 && num <= uids.length) return num - 1
    if (num === 0 && uids.length > 0) return 0
  }
  return -1
}

class User {
  async getUserInfo(qq) {
    const raw = setting.getData('data/user/' + qq + '/info', {}, 'yunzai')
    return normalizeInfo(raw)
  }

  async getActiveUid(qq) {
    const info = await this.getUserInfo(qq)
    if (!info.uids.length) return ''
    return info.uids[info.active ?? 0] || ''
  }

  async bindUids(group, qq, uid) {
    const normalizedUid = String(uid ?? '').trim()
    if (!/^\d{1,15}$/.test(normalizedUid)) {
      throw new Error('请输入正确的数字 UID')
    }
    const info = await this.getUserInfo(qq)
    const existIdx = info.uids.indexOf(normalizedUid)
    if (existIdx === -1) {
      info.uids.push(normalizedUid)
      info.active = info.uids.length - 1
    } else {
      info.active = existIdx
    }
    setting.setData('data/user/' + qq + '/info', info, 'yunzai')
    return info
  }

  async unbindUids(group, qq, uidOrIndex) {
    const info = await this.getUserInfo(qq)
    const index = resolveUidIndex(info.uids, uidOrIndex)
    if (index > -1 && index < info.uids.length) {
      info.uids.splice(index, 1)
      if (info.uids.length === 0) {
        delete info.active
      } else if (info.active >= info.uids.length) {
        info.active = info.uids.length - 1
      } else if (info.active > index) {
        info.active -= 1
      }
    } else {
      throw new Error('未查到对应序号或 UID')
    }
    setting.setData('data/user/' + qq + '/info', info, 'yunzai')
    return info
  }

  async changeUids(qq, uidOrIndex) {
    const info = await this.getUserInfo(qq)
    const index = resolveUidIndex(info.uids, uidOrIndex)
    if (index > -1 && index < info.uids.length) {
      info.active = index
    } else {
      throw new Error('未查到对应序号或 UID')
    }
    setting.setData('data/user/' + qq + '/info', info, 'yunzai')
    return info
  }

  async getGameInfo(uid, isUpdate) {
    if (isUpdate) await this.updateGameInfo(uid)
    const fallback = { uid, heros: [], characters: [], items: [], account: null }
    // 优先读导入的 yoyo-data 整包
    try {
      const { loadUidData } = await import('./gacha.js')
      const data = loadUidData(uid, setting.yunzaiPath)
      if (data) {
        return {
          uid: String(uid),
          account: data.account,
          characters: data.characters,
          items: data.items,
          gacha: data.gacha,
          heros: data.characters,
          updated_at: data.updated_at,
          resource_version: data.resource_version,
        }
      }
    } catch {}
    return setting.getData('data/uid/' + uid + '/info', fallback, 'yunzai')
  }

  async updateGameInfo(uid) {
    // 保留空壳写入兼容旧调用；真实账号数据由 ~导入抽卡 写入 data.json
    setting.setData('data/uid/' + uid + '/info', { uid, heros: [] }, 'yunzai')
  }
}

export default new User()
