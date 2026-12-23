/**
 * 0.8.22 他的代码台 · 导出给技术部。
 * 打包成一个 zip（不压缩的 STORE 格式，文件名 UTF-8）：项目文件夹里放全部文件 + README.md（项目名、他的说明、版本时间、
 * 最近运行结果 / 报错、她的批注、给技术部的接入说明）+ bw-code-desk.json（能再导入回代码台）。
 * 也能「复制为文本」：所有文件按路径拼成一段。纯函数，不碰 DOM。
 */
import { STATUS_LABEL, deskDateTime, runStatusLabel, type DeskFile, type DeskProject } from '@/lib/codeDesk'

let CRC_TABLE: Uint32Array | null = null
export function crc32(data: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      CRC_TABLE[n] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function dosTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getFullYear())
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  }
}

export interface ZipEntry {
  path: string
  data: Uint8Array
}

/** 最简单的 zip：STORE（不压缩），通用标志位 bit 11 = 文件名是 UTF-8 */
export function buildZip(entries: ZipEntry[], when = new Date()): Uint8Array {
  const enc = new TextEncoder()
  const { time, date } = dosTime(when)
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const e of entries) {
    const name = enc.encode(e.path)
    const crc = crc32(e.data)
    const lh = new DataView(new ArrayBuffer(30))
    lh.setUint32(0, 0x04034b50, true)
    lh.setUint16(4, 20, true)
    lh.setUint16(6, 0x0800, true)
    lh.setUint16(8, 0, true)
    lh.setUint16(10, time, true)
    lh.setUint16(12, date, true)
    lh.setUint32(14, crc, true)
    lh.setUint32(18, e.data.length, true)
    lh.setUint32(22, e.data.length, true)
    lh.setUint16(26, name.length, true)
    lh.setUint16(28, 0, true)
    const local = new Uint8Array(30 + name.length + e.data.length)
    local.set(new Uint8Array(lh.buffer), 0)
    local.set(name, 30)
    local.set(e.data, 30 + name.length)
    locals.push(local)
    const ch = new DataView(new ArrayBuffer(46))
    ch.setUint32(0, 0x02014b50, true)
    ch.setUint16(4, 20, true)
    ch.setUint16(6, 20, true)
    ch.setUint16(8, 0x0800, true)
    ch.setUint16(10, 0, true)
    ch.setUint16(12, time, true)
    ch.setUint16(14, date, true)
    ch.setUint32(16, crc, true)
    ch.setUint32(20, e.data.length, true)
    ch.setUint32(24, e.data.length, true)
    ch.setUint16(28, name.length, true)
    ch.setUint32(42, offset, true)
    const central = new Uint8Array(46 + name.length)
    central.set(new Uint8Array(ch.buffer), 0)
    central.set(name, 46)
    centrals.push(central)
    offset += local.length
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, entries.length, true)
  end.setUint16(10, entries.length, true)
  end.setUint32(12, cdSize, true)
  end.setUint32(16, offset, true)
  const out = new Uint8Array(offset + cdSize + 22)
  let p = 0
  for (const l of locals) (out.set(l, p), (p += l.length))
  for (const c of centrals) (out.set(c, p), (p += c.length))
  out.set(new Uint8Array(end.buffer), p)
  return out
}

/** 文件夹 / 文件名里不能用的字符换掉 */
export function exportSlug(name: string): string {
  return name.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'code-desk'
}

export interface ExportNames {
  hisName: string
  herName: string
  now?: number
}

export function buildExportReadme(p: DeskProject, n: ExportNames): string {
  const now = n.now ?? Date.now()
  const run = p.lastRun
  const lines = [
    `# ${p.name}`,
    '',
    `${n.hisName}在「他的代码台」里写的小作品，由${n.herName}导出给技术部审核。`,
    '',
    `- 状态：${STATUS_LABEL[p.status]}`,
    `- ${n.hisName}的说明：${p.deliveryNote || '（没写）'}`,
    `- 交付时间：${p.deliveredAt ? deskDateTime(p.deliveredAt) : '—'}`,
    `- 版本时间（最后修改）：${deskDateTime(p.updatedAt)}（${p.lastEditor === 'him' ? n.hisName : n.herName}改的）`,
    `- 导出时间：${deskDateTime(now)}`,
    `- 最近运行：${run ? `${runStatusLabel(run)}（${deskDateTime(run.at)}，${run.by === 'him' ? n.hisName : n.herName}触发）` : '还没运行过'}`,
    ...(run?.firstError ? [`- 最近报错：${run.firstError}`] : []),
    `- ${n.herName}的批注：${p.herNote || '（没有）'}`,
    '',
    '## 文件',
    '',
    ...p.files.map((f) => `- \`${f.path}\`（${f.content.length} 字）`),
    '',
    '## 给技术部',
    '',
    '- 入口是 `index.html`（没有就第一个 .html）。代码台运行时：index.html 用 `<link href>` / `<script src>` 引用的项目文件会被内联；**没被引用的 .css 会自动放进 head、.js 按文件顺序放在 body 最后**——放进 App 前请在 index.html 里补上对应的引用。',
    '- 代码台沙盒：`sandbox="allow-scripts"`（无 allow-same-origin）+ CSP `default-src \'none\'`、`connect-src \'none\'`，不能联网；`fetch(\'data.json\')` 这类请求由代码台从项目文件里直接返回。上线后要换成真实的相对路径请求（文件放在同一目录就能用）。',
    '- 代码台不支持多文件 ES module `import`；alert / confirm / prompt 在沙盒里只记日志。',
    '- `bw-code-desk.json` 是整个项目的数据，可以在代码台「导入」读回去。',
    '- 接入方法见仓库 `docs/HANDOFF.md`「代码台作品接入」一节。代码台本身永远只是沙盒副本，不会改 App、不会推送。',
    '',
  ]
  return lines.join('\n')
}

export function exportJson(p: DeskProject): string {
  return JSON.stringify({ __bwCodeDesk: 1, name: p.name, status: p.status, files: p.files }, null, 2)
}

/** zip 包：<项目名>/全部文件 + README.md + bw-code-desk.json */
export function buildExportZip(p: DeskProject, n: ExportNames): { fileName: string; bytes: Uint8Array } {
  const enc = new TextEncoder()
  const dir = exportSlug(p.name)
  const entries: ZipEntry[] = p.files.map((f) => ({ path: `${dir}/${f.path}`, data: enc.encode(f.content) }))
  if (!p.files.some((f) => f.path === 'README.md')) entries.push({ path: `${dir}/README.md`, data: enc.encode(buildExportReadme(p, n)) })
  else entries.push({ path: `${dir}/README-代码台导出.md`, data: enc.encode(buildExportReadme(p, n)) })
  entries.push({ path: `${dir}/bw-code-desk.json`, data: enc.encode(exportJson(p)) })
  return { fileName: `${dir}.zip`, bytes: buildZip(entries, new Date(n.now ?? Date.now())) }
}

/** 复制为文本：README 在前，所有文件按路径拼成一段 */
export function projectAsText(p: DeskProject, n: ExportNames, files: DeskFile[] = p.files): string {
  const parts = [buildExportReadme(p, n), '---', '']
  for (const f of files) parts.push(`===== ${f.path} =====`, f.content, '')
  return parts.join('\n')
}
