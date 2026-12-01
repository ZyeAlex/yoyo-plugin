import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { buildGateFileName, getGatePackPaths, getGateVersion, packGateExe, verifyPackedBuffer } from '../pack.js'

function extractEnv(packed) {
  const peSize = packed.readUInt32LE(packed.length - 4)
  const envLen = packed.readUInt32LE(peSize)
  return packed.subarray(peSize + 4, peSize + 4 + envLen).toString('utf8')
}

test('版本读 yoyo-gate 写在 build/.env 里的 YOYO_GATE_VERSION', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yoyo-gate-ver-'))
  try {
    fs.writeFileSync(path.join(tmp, '.env'), 'YOYO_GATE_SECONDS=3600\nYOYO_GATE_VERSION=1.4.2\n')
    assert.equal(getGateVersion({ build: tmp }), '1.4.2')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('真实 gate/build/.env 里的版本能被读到', () => {
  const env = fs.readFileSync(new URL('../build/.env', import.meta.url), 'utf8')
  const m = env.match(/^\s*YOYO_GATE_VERSION\s*=\s*(\S+)/m)
  assert.ok(m, 'build/.env 应带 yoyo-gate 写入的 YOYO_GATE_VERSION')
  assert.equal(getGateVersion(), m[1])
})

test('buildGateFileName 带 v 前缀、网络类型与可选 QQ', () => {
  assert.equal(buildGateFileName({ version: '1.0.0' }), 'yoyo-gate-v1.0.0.exe')
  assert.equal(buildGateFileName({ version: '1.0.0', net: 'lan' }), 'yoyo-gate-v1.0.0-lan.exe')
  assert.equal(
    buildGateFileName({ version: '1.0.0', net: 'lan', qq: '384365260' }),
    'yoyo-gate-v1.0.0-lan-384365260.exe',
  )
  assert.equal(
    buildGateFileName({ version: '1.0.0', qq: '384365260' }),
    'yoyo-gate-v1.0.0-384365260.exe',
  )
  // 非法字符清洗，避免路径穿越 / 空白
  assert.equal(buildGateFileName({ version: '1.0.0+build 7', qq: '12/3' }), 'yoyo-gate-v1.0.0build7-123.exe')
})

test('外网包与内网包产物路径互不相同', () => {
  const wan = getGatePackPaths('wan')
  const lan = getGatePackPaths('lan')
  assert.match(path.basename(wan.outRoot), /^yoyo-gate-v.+\.exe$/)
  assert.match(path.basename(lan.outRoot), /^yoyo-gate-v.+-lan\.exe$/)
  assert.notEqual(wan.outRoot, lan.outRoot)
  assert.equal(wan.version, lan.version)
})

test('packGateExe 只注入 SERVER/TOKEN，不改 yoyo-gate 写的版本', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yoyo-gate-pack-'))
  try {
    const template = fs.readFileSync(new URL('../build/.env', import.meta.url), 'utf8')
    const templateVersion = (template.match(/^\s*YOYO_GATE_VERSION\s*=\s*(\S+)/m) || [])[1]

    const out = path.join(tmp, buildGateFileName({ net: 'lan' }))
    packGateExe({
      server: 'http://192.168.1.10:2536/yoyo/gate/collect?qq=1',
      token: 'tok',
      net: 'lan',
      out,
    })
    const buf = fs.readFileSync(out)
    verifyPackedBuffer(buf)

    const env = extractEnv(buf)
    assert.match(env, /^YOYO_GATE_SERVER=http:\/\/192\.168\.1\.10:2536\/yoyo\/gate\/collect\?qq=1$/m)
    assert.match(env, /^YOYO_GATE_TOKEN=tok$/m)
    assert.equal((env.match(/^\s*YOYO_GATE_VERSION\s*=\s*(\S+)$/m) || [])[1], templateVersion)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('内网包与外网包只差注入的 SERVER', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yoyo-gate-net-'))
  try {
    const wanOut = path.join(tmp, 'wan.exe')
    const lanOut = path.join(tmp, 'lan.exe')
    packGateExe({ server: 'http://1.2.3.4:2536/yoyo/gate/collect', token: 't', net: 'wan', out: wanOut })
    packGateExe({ server: 'http://192.168.1.5:2536/yoyo/gate/collect', token: 't', net: 'lan', out: lanOut })

    const wanEnv = extractEnv(fs.readFileSync(wanOut))
    const lanEnv = extractEnv(fs.readFileSync(lanOut))
    assert.match(wanEnv, /YOYO_GATE_SERVER=http:\/\/1\.2\.3\.4:2536/)
    assert.match(lanEnv, /YOYO_GATE_SERVER=http:\/\/192\.168\.1\.5:2536/)
    const strip = (s) => s.replace(/^YOYO_GATE_SERVER=.*$/m, '')
    assert.equal(strip(wanEnv), strip(lanEnv))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
