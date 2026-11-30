#!/usr/bin/env node
/**
 * 一次性重建 launcher stub（嵌入图标 + requireAdministrator）。
 * 仅改 yoyo_gate_launcher.c / 图标 / 清单时需要；日常打包不跑这个。
 * 依赖：x86_64-w64-mingw32-gcc / windres
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const GATE = path.dirname(fileURLToPath(import.meta.url))
const LAUNCHER = path.join(GATE, 'launcher')
const PNG = path.join(GATE, '..', 'resources', 'common', 'theme', 'logo_c.png')
const ICO = path.join(LAUNCHER, 'yoyo-gate.ico')
const MANIFEST = path.join(LAUNCHER, 'yoyo_gate_launcher.manifest')
const RC = path.join(LAUNCHER, 'yoyo_gate_launcher.rc')
const RES = path.join(LAUNCHER, 'yoyo_gate_launcher_res.o')
const SRC = path.join(LAUNCHER, 'yoyo_gate_launcher.c')
const OUT = path.join(LAUNCHER, 'yoyo_gate_launcher.exe')

const CC = process.env.MINGW_CC || 'x86_64-w64-mingw32-gcc'
const WINDRES = process.env.MINGW_WINDRES || 'x86_64-w64-mingw32-windres'

function pngToIco(pngPath, icoPath) {
  const png = fs.readFileSync(pngPath)
  if (png.subarray(0, 8).toString('binary') !== '\x89PNG\r\n\x1a\n') {
    throw new Error(`not a PNG: ${pngPath}`)
  }
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  const wByte = width >= 256 ? 0 : width
  const hByte = height >= 256 ? 0 : height
  const offset = 6 + 16
  const hdr = Buffer.alloc(6 + 16)
  hdr.writeUInt16LE(0, 0)
  hdr.writeUInt16LE(1, 2)
  hdr.writeUInt16LE(1, 4)
  hdr[6] = wByte
  hdr[7] = hByte
  hdr[8] = 0
  hdr[9] = 0
  hdr.writeUInt16LE(1, 10)
  hdr.writeUInt16LE(32, 12)
  hdr.writeUInt32LE(png.length, 14)
  hdr.writeUInt32LE(offset, 18)
  fs.writeFileSync(icoPath, Buffer.concat([hdr, png]))
  console.log(`icon ${width}x${height} -> ${path.basename(icoPath)}`)
}

if (!fs.existsSync(PNG)) throw new Error(`missing ${PNG}`)
if (!fs.existsSync(SRC)) throw new Error(`missing ${SRC}`)
if (!fs.existsSync(MANIFEST)) throw new Error(`missing ${MANIFEST}`)

fs.mkdirSync(LAUNCHER, { recursive: true })
pngToIco(PNG, ICO)
fs.writeFileSync(
  RC,
  [
    'IDI_ICON1 ICON "yoyo-gate.ico"',
    '1 24 "yoyo_gate_launcher.manifest"',
    '',
  ].join('\n'),
  'utf8',
)

execFileSync(WINDRES, ['-i', RC, '-o', RES, '--output-format=coff'], {
  cwd: LAUNCHER,
  stdio: 'inherit',
})
execFileSync(
  CC,
  [SRC, RES, '-o', OUT, '-mwindows', '-O2', '-s', '-luser32'],
  { cwd: LAUNCHER, stdio: 'inherit' },
)

console.log('built', OUT, `(${fs.statSync(OUT).size} bytes, requireAdministrator)`)
