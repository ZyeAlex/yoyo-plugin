import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {
  GATE_PROBE_PATH,
  clearProbeCache,
  consumeProbeChallenge,
  extractLocalIpsFromInterfaces,
   normalizeBase,
  probePublicBase,
  selectPrimaryPanelBase,
} from '../panel-url-core.js'

test('显式协议的域名不补本地端口（CF Tunnel / 反代场景）', () => {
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
  assert.equal(normalizeBase('https://a.com/sub/', 2536), 'https://a.com/sub')
})

test('唯一网络判定 1：配置了 yoyoPanelPublicUrl 时直接采用且不发公网探测', async () => {
  let probed = 0
  const res = await selectPrimaryPanelBase({
    publicBase: 'https://yoyo.example.com',
    remoteBases: ['http://1.2.3.4:2536'],
    localBases: ['http://192.168.1.10:2536'],
    port: 2536,
    probeFn: async () => {
      probed += 1
      return true
    },
  })
  assert.deepEqual(res, { baseUrl: 'https://yoyo.example.com', kind: 'custom' })
  assert.equal(probed, 0)
})

test('唯一网络判定 2：未配域名且公网探测可达时采用外网地址', async () => {
  const res = await selectPrimaryPanelBase({
    publicBase: '',
    remoteBases: ['http://203.0.113.8:2536'],
    localBases: ['http://10.0.4.12:2536'],
    port: 2536,
    probeFn: async (url) => url === 'http://203.0.113.8:2536',
  })
  assert.deepEqual(res, { baseUrl: 'http://203.0.113.8:2536', kind: 'wan' })
})

test('唯一网络判定 3：非公网（公网探测不通或无出口 IP）时回退内网地址', async () => {
  const res = await selectPrimaryPanelBase({
    publicBase: '',
    remoteBases: ['http://203.0.113.8:2536'],
    localBases: ['http://192.168.31.20:2536'],
    port: 2536,
    probeFn: async () => false,
  })
  assert.deepEqual(res, { baseUrl: 'http://192.168.31.20:2536', kind: 'lan' })
})

test('extractLocalIpsFromInterfaces 过滤容器/代理虚拟网卡并优先 192.168 段', () => {
  const ips = extractLocalIpsFromInterfaces(
    {
      lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
      docker0: [{ address: '172.17.0.1', family: 'IPv4' }],
      Mihomo: [{ address: '198.18.0.1', family: 'IPv4' }],
      eth0: [
        { address: '10.0.0.5', family: 'IPv4' },
        { address: '192.168.1.88', family: 'IPv4' },
        { address: 'fe80::1', family: 'IPv6' },
      ],
    },
    2536,
  )
  assert.deepEqual(ips, ['192.168.1.88:2536', '10.0.0.5:2536'])
})

test('probePublicBase 真实自回环挑战校验：本机服务返回匹配 echo 才算可达，伪造服务算不可达', async () => {
  clearProbeCache()

  // 真实本机服务（消费挑战并返回 echo）
  const realServer = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1')
    if (u.pathname === GATE_PROBE_PATH) {
      const echo = consumeProbeChallenge(u.searchParams.get('n'))
      if (echo) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, echo }))
        return
      }
    }
    res.writeHead(404).end()
  })

  // 伪造同端口其他进程（返回 200 但不认识挑战 nonce）
  const fakeServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true, echo: 'wrong' }))
  })

  await new Promise(resolve => realServer.listen(0, '127.0.0.1', resolve))
  await new Promise(resolve => fakeServer.listen(0, '127.0.0.1', resolve))

  try {
    const realPort = realServer.address().port
    const fakePort = fakeServer.address().port

    const okReal = await probePublicBase(`http://127.0.0.1:${realPort}`, { useCache: false })
    const okFake = await probePublicBase(`http://127.0.0.1:${fakePort}`, { useCache: false })

    assert.equal(okReal, true)
    assert.equal(okFake, false)
  } finally {
    realServer.close()
    fakeServer.close()
  }
})
