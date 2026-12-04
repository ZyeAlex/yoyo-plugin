/**
 * TEMPORARY: 定弦 grades 来自 promilia.wiki，待 BWIKI 角色图鉴提供定弦后删除本文件，
 * 并去掉 catalog.js 中的 attachPromiliaGrades 调用。
 */
import { gunzipSync } from 'zlib'

const PROMILIA_ORIGIN = 'https://promilia.wiki'
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const DEFAULT_CONCURRENCY = 5

/**
 * 定弦阶位图标文件名
 *
 * 所有角色的定弦图标都是同一套（按阶位 1~6 区分），已下载到
 * resources/common/hero/tex_icon_hero_grade_{阶}.webp，渲染时无需访问 promilia.wiki。
 * （resources/UI 专放在线拉取的图标，本地固定资源放 common/）
 * 若本地文件缺失，模板的 onerror 会隐藏图标，不影响文字。
 * @param {number} grade
 * @returns {string}
 */
export function gradeIconName(grade) {
  const lv = Number(grade) || 0
  return lv >= 1 && lv <= 6 ? `tex_icon_hero_grade_${lv}.webp` : ''
}

/**
 * @param {unknown} grades
 * @returns {{ id: string, grade: number, title: string, description: string, icon: string, cost: string }[]}
 */
export function normalizePromiliaGrades(grades) {
  if (!Array.isArray(grades)) return []
  return grades.map(row => ({
    id: String(row?.id ?? ''),
    grade: Number(row?.grade) || 0,
    title: row?.title || '',
    description: row?.description || '',
    // 用本地统一图标，不依赖源站 CDN（图标按阶位复用，非角色专属）
    icon: gradeIconName(row?.grade),
    cost: row?.cost || '',
  })).filter(row => row.grade > 0)
}

async function fetchPromiliaHeroDetail(heroId) {
  const url = `${PROMILIA_ORIGIN}/content/v2/details/hero/${heroId}.json.gz`
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept': 'application/gzip,application/json,*/*',
      'Referer': `${PROMILIA_ORIGIN}/hero/${heroId}`,
    },
  })
  if (!res.ok) throw new Error(`promilia hero ${heroId} HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  const text = buf[0] === 0x1f && buf[1] === 0x8b
    ? gunzipSync(buf).toString('utf8')
    : buf.toString('utf8')
  return JSON.parse(text)
}

/**
 * @param {string|number} heroId
 * @returns {Promise<ReturnType<typeof normalizePromiliaGrades>>}
 */
export async function fetchHeroGrades(heroId) {
  const detail = await fetchPromiliaHeroDetail(heroId)
  return normalizePromiliaGrades(detail?.heroProfile?.grades)
}

async function mapPool(items, concurrency, worker) {
  const results = new Array(items.length)
  let next = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(runners)
  return results
}

/**
 * 为 BWIKI 拉到的角色列表附加临时定弦字段 grades。
 * 单角色失败时 grades=[]，不阻断整次更新。
 * @param {Array<{ id?: string }>} heroes
 * @param {{ concurrency?: number }} [options]
 */
export async function attachPromiliaGrades(heroes, { concurrency = DEFAULT_CONCURRENCY } = {}) {
  if (!heroes?.length) return heroes || []
  logger.info(`[yoyo-plugin][wiki] TEMPORARY: 从 promilia.wiki 拉取 ${heroes.length} 条角色定弦 grades...`)
  let ok = 0
  let empty = 0
  await mapPool(heroes, concurrency, async (hero) => {
    const id = hero?.id
    if (!id) {
      hero.grades = []
      empty++
      return
    }
    try {
      const grades = await fetchHeroGrades(id)
      hero.grades = grades
      if (grades.length) ok++
      else empty++
    } catch (error) {
      hero.grades = []
      empty++
      logger.warn(`[yoyo-plugin][wiki] promilia grades 失败 ${id}: ${error.message}`)
    }
  })
  logger.info(`[yoyo-plugin][wiki] TEMPORARY: promilia grades 完成，成功 ${ok}，空/失败 ${empty}`)
  return heroes
}
