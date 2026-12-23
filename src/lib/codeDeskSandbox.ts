/**
 * 0.8.22 他的代码台 · 沙盒。
 * - iframe 只有 sandbox="allow-scripts"，**没有** allow-same-origin：页面是不透明源，读不到小屋的 localStorage / IndexedDB / Cookie / 密钥，也碰不到父页 DOM。
 * - srcdoc 首个 meta 是 CSP：default-src 'none'、connect-src 'none'、img 只认 data:/blob:，不能联网、不能偷偷发请求。
 * - console / 报错 / alert 通过 postMessage 回到父页（带 runId，父页还核对 event.source），每行截断。
 * - 死循环保护：给 for / while / do 循环体开头插一个检查，一个同步任务里循环连续跑超过 2 秒就抛错打断；
 *   父页这边 5 秒内收不到「加载完」就标记超时（之后 1 秒一次心跳，5 秒没心跳也算卡住）。
 */
import { LOG_ENTRY_MAX, entryHtml, extOf, type DeskFile, type DeskLog, type DeskRunStatus } from '@/lib/codeDesk'

export const SANDBOX_ATTR = 'allow-scripts'
export const DESK_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'"
export const RUN_SETTLE_MS = 1500
export const RUN_TIMEOUT_MS = 5000
export const LOOP_LIMIT_MS = 2000
export const LOG_KEEP = 300

/* ============================ 死循环保护 ============================ */

const ID = /[A-Za-z0-9_$]/
const REGEX_BEFORE = /[(,=:[!&|?{};+\-*%<>~^]/

/** 跳过从 i 开始的字符串 / 注释 / 模板字符串 / 正则，返回之后的位置；不是这些返回 -1 */
function skipLiteral(src: string, i: number, prevSignificant: string): number {
  const c = src[i]
  const n = src[i + 1]
  if (c === '/' && n === '/') {
    const e = src.indexOf('\n', i)
    return e < 0 ? src.length : e
  }
  if (c === '/' && n === '*') {
    const e = src.indexOf('*/', i + 2)
    return e < 0 ? src.length : e + 2
  }
  if (c === '"' || c === "'" || c === '`') {
    let j = i + 1
    while (j < src.length) {
      if (src[j] === '\\') j += 2
      else if (src[j] === c) return j + 1
      else if (c !== '`' && src[j] === '\n') return j
      else j++
    }
    return src.length
  }
  if (c === '/' && (!prevSignificant || REGEX_BEFORE.test(prevSignificant))) {
    let j = i + 1
    let inClass = false
    while (j < src.length && src[j] !== '\n') {
      if (src[j] === '\\') j += 2
      else if (src[j] === '[') (inClass = true), j++
      else if (src[j] === ']') (inClass = false), j++
      else if (src[j] === '/' && !inClass) {
        j++
        while (j < src.length && /[a-z]/i.test(src[j])) j++
        return j
      } else j++
    }
    return j
  }
  return -1
}

function skipSpace(src: string, i: number): number {
  for (;;) {
    while (i < src.length && /\s/.test(src[i])) i++
    if (src[i] === '/' && (src[i + 1] === '/' || src[i + 1] === '*')) {
      i = skipLiteral(src, i, '')
      continue
    }
    return i
  }
}

/** 从 i（应是 '('）找到配对的 ')' 之后的位置 */
function skipParens(src: string, i: number): number {
  let depth = 0
  let prev = '('
  while (i < src.length) {
    const lit = skipLiteral(src, i, prev)
    if (lit >= 0) {
      i = lit
      prev = 'a'
      continue
    }
    const c = src[i]
    if (c === '(') depth++
    else if (c === ')') {
      depth--
      if (depth === 0) return i + 1
    }
    if (!/\s/.test(c)) prev = c
    i++
  }
  return -1
}

/** 给每个 for / while / do 的 `{` 后面插 `__bwLoop();`（没有花括号的单句循环不动，靠 5 秒超时兜底） */
export function loopProtect(src: string, guard = '__bwLoop();'): string {
  const inserts: number[] = []
  let i = 0
  let prev = ''
  while (i < src.length) {
    const lit = skipLiteral(src, i, prev)
    if (lit >= 0) {
      i = lit
      prev = 'a'
      continue
    }
    const c = src[i]
    if (ID.test(c) && !ID.test(src[i - 1] || '') && src[i - 1] !== '.') {
      let j = i
      while (j < src.length && ID.test(src[j])) j++
      const word = src.slice(i, j)
      if (word === 'for' || word === 'while') {
        const k = skipSpace(src, j)
        if (src[k] === '(') {
          const end = skipParens(src, k)
          if (end > 0) {
            const b = skipSpace(src, end)
            if (src[b] === '{') inserts.push(b + 1)
          }
        }
      } else if (word === 'do') {
        const b = skipSpace(src, j)
        if (src[b] === '{') inserts.push(b + 1)
      }
      prev = 'a'
      i = j
      continue
    }
    if (!/\s/.test(c)) prev = c
    i++
  }
  if (!inserts.length) return src
  let out = ''
  let last = 0
  for (const at of inserts) {
    out += src.slice(last, at) + guard
    last = at
  }
  return out + src.slice(last)
}

/* ============================ srcdoc ============================ */

const escapeScript = (s: string) => s.replace(/<\/script/gi, '<\\/script')
const escapeStyle = (s: string) => s.replace(/<\/style/gi, '<\\/style')

/** 入口 HTML 可能是完整文档：拆出 head 里的东西和 body 里的东西（去掉它自带的 CSP meta） */
export function splitHtml(html: string): { head: string; body: string } {
  const headM = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i)
  const bodyM = html.match(/<body[^>]*>([\s\S]*?)(?:<\/body>|$)/i)
  if (!headM && !bodyM) return { head: '', body: html.replace(/<!doctype[^>]*>/i, '').replace(/<\/?html[^>]*>/gi, '') }
  return {
    head: (headM?.[1] ?? '').replace(/<meta[^>]+http-equiv[^>]*>/gi, ''),
    body: bodyM ? bodyM[1] : html.replace(/<!doctype[^>]*>/i, '').replace(/<head[^>]*>[\s\S]*?<\/head>/i, '').replace(/<\/?html[^>]*>/gi, ''),
  }
}

const normRef = (u: string) => u.trim().replace(/^\.\//, '').replace(/^\//, '').split(/[?#]/)[0]

function bridgeScript(runId: string, table: [number, number, string][], files: Record<string, string>): string {
  // 一行写完：替换占位符不改变行数（报错行号要对得上）
  const T = JSON.stringify(table).replace(/</g, '\\u003c')
  const FS = JSON.stringify(files).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  return `(function(){var R=${JSON.stringify(runId)},T=${T},FS=${FS},P=parent,M=${LOG_ENTRY_MAX * 5};function where(n){for(var i=0;i<T.length;i++){if(n>=T[i][0]&&n<=T[i][1])return '（'+T[i][2]+' 第 '+(n-T[i][0]+1)+' 行）'}return ''}function s(v){try{if(typeof v==='string')return v;if(v instanceof Error)return v.name+': '+v.message;if(typeof v==='function')return 'function '+(v.name||'');var j=JSON.stringify(v);return j===undefined?String(v):j}catch(e){try{return String(v)}catch(_){return '[无法显示]'}}}function post(m){m.__bwDesk=1;m.runId=R;try{P.postMessage(m,'*')}catch(e){}}['log','info','warn','error','debug'].forEach(function(k){var o=console[k];console[k]=function(){var a=[].slice.call(arguments).map(s).join(' ');post({type:'log',level:k==='debug'?'log':k,text:a.slice(0,M)});try{o&&o.apply(console,arguments)}catch(e){}}});window.addEventListener('error',function(e){post({type:'log',level:'error',text:String(e.message||'Error')+(e.lineno?where(e.lineno):'')})});window.addEventListener('unhandledrejection',function(e){post({type:'log',level:'error',text:'未处理的 Promise 拒绝：'+s(e.reason)})});window.alert=function(m){post({type:'log',level:'info',text:'alert：'+s(m)})};window.confirm=function(m){post({type:'log',level:'info',text:'confirm：'+s(m)+'（沙盒里自动回答「取消」）'});return false};window.prompt=function(m){post({type:'log',level:'info',text:'prompt：'+s(m)+'（沙盒里自动回答空）'});return null};var of=window.fetch;window.fetch=function(u){try{var r=typeof u==='string'?u:(u&&u.url)||'';var p=r.replace(/^\\.\\//,'').replace(/^\\//,'').split(/[?#]/)[0];if(Object.prototype.hasOwnProperty.call(FS,p)){var t=/\\.json$/i.test(p)?'application/json':/\\.css$/i.test(p)?'text/css':/\\.svg$/i.test(p)?'image/svg+xml':'text/plain';return Promise.resolve(new Response(FS[p],{status:200,headers:{'content-type':t+';charset=utf-8'}}))}}catch(e){}return of.apply(this,arguments)};window.__bwLoop=(function(){var t0=0,last=0;return function(){var n=Date.now();if(n-last>100)t0=n;last=n;if(n-t0>${LOOP_LIMIT_MS}){t0=n;throw new Error('疑似死循环：一个循环连续跑了 ${LOOP_LIMIT_MS / 1000} 秒以上，代码台把它打断了')}}})();window.addEventListener('load',function(){post({type:'loaded'})});setInterval(function(){post({type:'ping'})},1000)})();`
}

interface ScriptPart {
  attrs: string
  code: string
  path: string
}

/**
 * 把项目的文件拼成一个 srcdoc：入口 index.html（没有就第一个 .html）；
 * 它用 <link href> / <script src> 引用的项目文件就地内联；没被引用的 .css 放进 head、.js 按文件顺序放到 body 最后；
 * 其余文件（data.json 等）给 fetch 读。所有 JS 都过一遍死循环保护。
 */
export function buildSrcdoc(files: DeskFile[], runId: string): string {
  const map = new Map(files.map((f) => [f.path, f.content]))
  const entry = entryHtml(files)
  const used = new Set<string>(entry ? [entry.path] : [])
  const scripts: ScriptPart[] = []
  const tok = (i: number) => `\u0000BWJS${i}\u0000`
  const inlineRefs = (html: string) =>
    html
      .replace(/<link\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>/gi, (whole, href: string) => {
        const p = normRef(href)
        if (!/stylesheet/i.test(whole) || !map.has(p)) return whole
        used.add(p)
        return `<style data-file="${p}">\n${escapeStyle(map.get(p) ?? '')}\n</style>`
      })
      .replace(/<script\b([^>]*?)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (whole, a1: string, src: string, a2: string) => {
        const p = normRef(src)
        if (!map.has(p)) return whole
        used.add(p)
        scripts.push({ attrs: `${a1}${a2}`.replace(/\s+/g, ' ').trim(), code: map.get(p) ?? '', path: p })
        return tok(scripts.length - 1)
      })
      .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (whole, attrs: string, code: string) => {
        if (/\bsrc\s*=/.test(attrs) || /type\s*=\s*["'](?!module|text\/javascript|application\/javascript)[^"']*["']/i.test(attrs)) return whole
        scripts.push({ attrs: attrs.trim(), code, path: `${entry?.path ?? 'index.html'} 内联脚本` })
        return tok(scripts.length - 1)
      })
  const { head, body } = splitHtml(entry?.content ?? '')
  const headIn = inlineRefs(head)
  const bodyIn = inlineRefs(body)
  const extraCss = files.filter((f) => extOf(f.path) === 'css' && !used.has(f.path))
  const extraJs = files.filter((f) => /^m?js$/.test(extOf(f.path)) && !used.has(f.path))
  for (const f of extraJs) scripts.push({ attrs: '', code: f.content, path: f.path })
  const virtual: Record<string, string> = {}
  for (const f of files) if (f !== entry && f.content.length <= 200_000) virtual[f.path] = f.content
  const doc = [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    `<meta http-equiv="Content-Security-Policy" content="${DESK_CSP}">`,
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<script>\u0000BRIDGE\u0000</script>',
    '<style>html,body{margin:0}body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;padding:12px;box-sizing:border-box}</style>',
    headIn,
    ...extraCss.map((f) => `<style data-file="${f.path}">\n${escapeStyle(f.content)}\n</style>`),
    '</head>',
    '<body>',
    bodyIn,
    ...extraJs.map((_, i) => tok(scripts.length - extraJs.length + i)),
    '</body>',
    '</html>',
  ].join('\n')
  // 按顺序展开脚本占位，记下每段脚本在 srcdoc 里从第几行开始
  const table: [number, number, string][] = []
  let out = ''
  let last = 0
  for (const m of doc.matchAll(/\u0000BWJS(\d+)\u0000/g)) {
    out += doc.slice(last, m.index)
    const sp = scripts[Number(m[1])]
    const open = `<script${sp.attrs ? ` ${sp.attrs}` : ''}>\n`
    const code = escapeScript(loopProtect(sp.code))
    const start = out.split('\n').length + 1
    table.push([start, start + code.split('\n').length - 1, sp.path])
    out += `${open}${code}\n</script>`
    last = (m.index ?? 0) + m[0].length
  }
  out += doc.slice(last)
  return out.replace('\u0000BRIDGE\u0000', bridgeScript(runId, table, virtual))
}

/* ============================ 运行 ============================ */

export interface DeskRunResult {
  runId: string
  status: DeskRunStatus
  errors: number
  logs: DeskLog[]
}

export interface DeskRunHandle {
  runId: string
  /** 加载完 1.5 秒后（或 5 秒超时）给出这一轮的结果 */
  done: Promise<DeskRunResult>
  /** 停止监听（预览页换代码 / 离开时调用） */
  dispose: () => void
}

export interface DeskRunOptions {
  settleMs?: number
  timeoutMs?: number
  onLog?: (log: DeskLog) => void
  /** 预览页：结果出来以后心跳断了 5 秒，标记卡住 */
  onStall?: () => void
  win?: Window
}

let seq = 0
export function newRunId(): string {
  seq += 1
  const rnd = typeof crypto !== 'undefined' && 'getRandomValues' in crypto ? crypto.getRandomValues(new Uint32Array(1))[0].toString(36) : Math.random().toString(36).slice(2)
  return `r${Date.now().toString(36)}${seq.toString(36)}${rnd}`
}

/** 把一条 postMessage 认成这一轮的消息（核对来源窗口和 runId） */
export function acceptDeskMessage(ev: { source: unknown; data: unknown }, frameWin: unknown, runId: string): { type: 'log' | 'loaded' | 'ping'; log?: DeskLog } | null {
  if (!frameWin || ev.source !== frameWin) return null
  const d = ev.data as Record<string, unknown> | null
  if (!d || typeof d !== 'object' || d.__bwDesk !== 1 || d.runId !== runId) return null
  if (d.type === 'loaded' || d.type === 'ping') return { type: d.type }
  if (d.type !== 'log') return null
  const level = d.level === 'warn' || d.level === 'error' || d.level === 'info' ? d.level : 'log'
  const text = typeof d.text === 'string' ? d.text.slice(0, LOG_ENTRY_MAX) : ''
  return { type: 'log', log: { level, text } }
}

/** 在给定 iframe 里跑一轮（预览页用可见的，后台用隐藏的） */
export function runInFrame(frame: HTMLIFrameElement, files: DeskFile[], opts: DeskRunOptions = {}): DeskRunHandle {
  const win = opts.win ?? window
  const settleMs = opts.settleMs ?? RUN_SETTLE_MS
  const timeoutMs = opts.timeoutMs ?? RUN_TIMEOUT_MS
  const runId = newRunId()
  const logs: DeskLog[] = []
  let loaded = false
  let finished = false
  let lastBeat = Date.now()
  const timers: ReturnType<typeof setTimeout>[] = []
  let stallTimer: ReturnType<typeof setInterval> | null = null
  let resolveDone: (r: DeskRunResult) => void = () => {}
  const done = new Promise<DeskRunResult>((r) => (resolveDone = r))
  const result = (status?: DeskRunStatus): DeskRunResult => {
    const errors = logs.filter((l) => l.level === 'error').length
    return { runId, status: status ?? (errors ? 'error' : 'ok'), errors, logs: [...logs] }
  }
  const finish = (status?: DeskRunStatus) => {
    if (finished) return
    finished = true
    resolveDone(result(status))
  }
  const onMsg = (ev: MessageEvent) => {
    const m = acceptDeskMessage(ev, frame.contentWindow, runId)
    if (!m) return
    lastBeat = Date.now()
    if (m.type === 'log' && m.log) {
      logs.push(m.log)
      if (logs.length > LOG_KEEP) logs.splice(0, logs.length - LOG_KEEP)
      opts.onLog?.(m.log)
    } else if (m.type === 'loaded' && !loaded) {
      loaded = true
      timers.push(setTimeout(() => finish(), settleMs))
    }
  }
  win.addEventListener('message', onMsg)
  frame.setAttribute('sandbox', SANDBOX_ATTR)
  frame.removeAttribute('allow')
  frame.srcdoc = buildSrcdoc(files, runId)
  timers.push(setTimeout(() => {
    if (!loaded) finish('timeout')
  }, timeoutMs))
  if (opts.onStall) {
    stallTimer = setInterval(() => {
      if (loaded && Date.now() - lastBeat > timeoutMs) {
        opts.onStall?.()
        lastBeat = Date.now()
      }
    }, 1000)
  }
  return {
    runId,
    done,
    dispose: () => {
      win.removeEventListener('message', onMsg)
      timers.forEach(clearTimeout)
      if (stallTimer) clearInterval(stallTimer)
      finish()
    },
  }
}

/** 后台跑一轮（他写标签 / 交给他测试）：屏幕外的隐藏 iframe，结果出来就拆掉 */
export async function runHidden(files: DeskFile[], opts: DeskRunOptions = {}): Promise<DeskRunResult> {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', SANDBOX_ATTR)
  frame.setAttribute('aria-hidden', 'true')
  frame.setAttribute('tabindex', '-1')
  frame.title = '代码台后台运行'
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:390px;height:700px;border:0;opacity:0;pointer-events:none'
  document.body.appendChild(frame)
  const h = runInFrame(frame, files, opts)
  try {
    return await h.done
  } finally {
    h.dispose()
    frame.remove()
  }
}
