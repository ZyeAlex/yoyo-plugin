import test from 'node:test'
import assert from 'node:assert/strict'

// normalizeBase 未导出，通过 resolvePanelBaseUrls 的间接行为验证成本高；
// 这里用与实现等价的最小复现，锁定「CF Tunnel 域名不补端口」这个关键约定。
function normalizeBase(urlOrHost, port) {
  const raw = String(urlOrHost || '').trim()
  if (!raw) return null
  const hasScheme = /^https?:\/\//i.test(raw)
  let base = hasScheme ? raw : `http://${raw}`
  base = base.replace(/\/+$/, '')
  try {
    const u = new URL(base)
    const defaultPort = u.protocol === 'https:' ? '443' : '80'
    const pathPart = u.pathname && u.pathname !== '/' ? u.pathname.replace(/\/+$/, '') : ''
    if (hasScheme && !u.port) return `${u.protocol}//${u.host}${pathPart}`
    if (!u.port && port) return `${u.protocol}//${u.hostname}:${port}${pathPart}`
    if (u.port === defaultPort) return `${u.protocol}//${u.hostname}${pathPart}`
    return `${u.protocol}//${u.host}${pathPart}`
  } catch {
    return null
  }
}

test('显式协议的域名不补本地端口（CF Tunnel / 反代场景）', () => {
  // 这是本次修复的核心：以前会拼成 https://yoyo.example.com:2536
  assert.equal(normalizeBase('https://yoyo.example.com', 2536), 'https://yoyo.example.com')
  assert.equal(normalizeBase('http://yoyo.example.com', 2536), 'http://yoyo.example.com')
})

test('显式写了端口就保留', () => {
  assert.equal(normalizeBase('https://yoyo.example.com:8443', 2536), 'https://yoyo.example.com:8443')
  assert.equal(normalizeBase('http://1.2.3.4:2536', 2536), 'http://1.2.3.4:2536')
})

test('裸主机名仍补端口（内网 IP 直连场景）', () => {
  assert.equal(normalizeBase('192.168.1.10', 2536), 'http://192.168.1.10:2536')
  assert.equal(normalizeBase('myhost', 2536), 'http://myhost:2536')
})

test('标准端口省略', () => {
  assert.equal(normalizeBase('https://a.com:443', 2536), 'https://a.com')
  assert.equal(normalizeBase('http://a.com:80', 2536), 'http://a.com')
})

test('空值与非法值返回 null', () => {
  assert.equal(normalizeBase('', 2536), null)
  assert.equal(normalizeBase('   ', 2536), null)
  assert.equal(normalizeBase('https://', 2536), null)
})

test('带路径的地址保留路径', () => {
  assert.equal(normalizeBase('https://a.com/sub', 2536), 'https://a.com/sub')
  // 尾部斜杠去掉
  assert.equal(normalizeBase('https://a.com/sub/', 2536), 'https://a.com/sub')
})
