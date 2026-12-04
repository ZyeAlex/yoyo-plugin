import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

// renderCache.js 依赖 setting（含 Yunzai 配置），单独测它易受环境影响；
// 这里复刻 fingerprint + key 组装逻辑，锁定「模板变更导致 key 变化」这一契约。
function templateFingerprint(absHtml) {
  try {
    const st = fs.statSync(absHtml)
    let extra = ''
    const cssPath = absHtml.replace(/\.html$/, '.css')
    if (fs.existsSync(cssPath)) {
      const cs = fs.statSync(cssPath)
      extra = `-${cs.mtimeMs}-${cs.size}`
    }
    const raw = `${st.mtimeMs}-${st.size}${extra}`
    let h = 0
    for (let i = 0; i < raw.length; i++) h = (h * 31 + raw.charCodeAt(i)) | 0
    return Math.abs(h).toString(36).slice(0, 8)
  } catch {
    return ''
  }
}

function buildPanelKey(uid, tpl, root = PLUGIN_ROOT) {
  const clean = String(tpl || '').replace(/\.html$/, '')
  const page = clean.split('/').filter(Boolean).pop() || 'panel'
  const fp = templateFingerprint(path.join(root, 'resources', `${clean}.html`))
  return `${uid}/${fp ? `${fp}/` : ''}${page}`
}

test('buildPanelKey 带模板指纹', () => {
  const key = buildPanelKey('12345', 'panel/character')
  const parts = key.split('/')
  assert.equal(parts[0], '12345')
  assert.equal(parts[parts.length - 1], 'character')
  assert.equal(parts.length, 3, `应含指纹段，实际: ${key}`)
  assert.ok(parts[1].length > 0 && parts[1].length <= 8)
})

test('buildPanelKey 对 .html 后缀不敏感', () => {
  assert.equal(
    buildPanelKey('1', 'panel/character'),
    buildPanelKey('1', 'panel/character.html'),
  )
})

test('buildPanelKey 稳定：同一模板多次调用结果一致', () => {
  assert.equal(buildPanelKey('1', 'panel/character'), buildPanelKey('1', 'panel/character'))
})

test('不同模板得到不同缓存路径', () => {
  const a = buildPanelKey('1', 'panel/character')
  const b = buildPanelKey('1', 'panel/index')
  assert.notEqual(a, b)
  assert.ok(a.endsWith('/character'))
  assert.ok(b.endsWith('/index'))
})

test('模板内容变化后指纹随之变化（缓存自动失效）', () => {
  const tmpRoot = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'panel-key-'))
  try {
    const dir = path.join(tmpRoot, 'resources/panel')
    fs.mkdirSync(dir, { recursive: true })
    const html = path.join(dir, 'probe.html')
    const css = path.join(dir, 'probe.css')

    fs.writeFileSync(html, '<div>v1</div>')
    fs.writeFileSync(css, '.a{}')
    const k1 = buildPanelKey('1', 'panel/probe', tmpRoot)

    // 改 HTML（显式设置 mtime，避免同毫秒内写入导致误判为未变化）
    fs.writeFileSync(html, '<div>v2-longer</div>')
    const future = Date.now() / 1000 + 10
    fs.utimesSync(html, future, future)
    const k2 = buildPanelKey('1', 'panel/probe', tmpRoot)
    assert.notEqual(k1, k2, 'HTML 变更后 key 应变化')

    // 只改 CSS 也应触发失效
    fs.writeFileSync(css, '.a{color:red}')
    fs.utimesSync(css, future + 10, future + 10)
    const k3 = buildPanelKey('1', 'panel/probe', tmpRoot)
    assert.notEqual(k2, k3, 'CSS 变更后 key 应变化')
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test('模板不存在时不崩溃，退化为无指纹 key', () => {
  const key = buildPanelKey('1', 'panel/not-exist')
  assert.equal(key, '1/not-exist')
})
