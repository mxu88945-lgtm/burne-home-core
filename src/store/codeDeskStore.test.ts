import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'

class MemoryStorage implements Storage {
  private data = new Map<string, string>()
  get length() { return this.data.size }
  clear() { this.data.clear() }
  getItem(key: string) { return this.data.get(key) ?? null }
  key(index: number) { return [...this.data.keys()][index] ?? null }
  removeItem(key: string) { this.data.delete(key) }
  setItem(key: string, value: string) { this.data.set(key, String(value)) }
}

const KEY = 'burne-home-core:code-desk'
const F = '```'

async function freshEnv() {
  await import('@/api/largeStorage').then((m) => m.flushLargeStorage()).catch(() => {})
  Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true })
  Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true })
  Object.defineProperty(globalThis, 'dispatchEvent', { value: () => true, configurable: true })
  vi.resetModules()
  const { idbDel } = await import('@/lib/idb')
  await idbDel(`state:${KEY}`)
}

const tick = () => new Promise((r) => setTimeout(r, 0))

async function setup() {
  await freshEnv()
  const store = await import('./codeDeskStore')
  await store.hydrateCodeDeskStore()
  const rt = await import('@/lib/codeDeskRuntime')
  const lib = await import('@/lib/codeDesk')
  const runs: string[] = []
  rt.__setDeskRunnerForTest(async (files) => {
    runs.push(files.map((f) => `${f.path}=${f.content}`).join(';'))
    return { runId: 'x', status: 'error', errors: 1, logs: [{ level: 'error', text: 'boom' }] }
  })
  const send = (text: string, session = 'chat-1') => rt.handleDeskOpsFromReply(lib.extractCodeDeskOps(text).ops, session)
  return { store, rt, lib, runs, send }
}

describe('他的代码台：存储 + 运行员', () => {
  it('他写文件 → 存进项目 → 后台运行 → 事件排队给原对话；角标；她打开清零；存在大仓库', async () => {
    const { store, rt, lib, runs, send } = await setup()
    expect(send(`[代码台:小时钟/main.js]\n${F}javascript\nboom()\n${F}`)).toEqual({ projectId: '1', name: '小时钟', kind: 'write' })
    expect(lib.deskBadgeCount(store.useCodeDeskStore.getState())).toBe(1)
    await tick()
    expect(runs).toEqual(['main.js=boom()'])
    expect(store.useCodeDeskStore.getState().projects[0].lastRun).toMatchObject({ status: 'error', errors: 1, by: 'him', firstError: 'boom' })
    expect(rt.takeDeskEvent('chat-2')).toBeNull()
    const ev = rt.takeDeskEvent('chat-1')!
    expect(ev.label).toContain('「小时钟」')
    expect(ev.prompt).toContain('自动回传第 1/3 轮')
    expect(ev.prompt).toContain('[error] boom')
    expect(rt.takeDeskEvent('chat-1')).toBeNull()
    store.useCodeDeskStore.getState().markSeen('1')
    expect(lib.deskBadgeCount(store.useCodeDeskStore.getState())).toBe(0)
    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toBe(`idb:state:${KEY}`)
    const { idbGet } = await import('@/lib/idb')
    expect(JSON.stringify(await idbGet(`state:${KEY}`))).toContain('boom()')
  })

  it('自动续答：同项目同对话 2 分钟内最多 3 轮；她手动交给他测试会清零；别的对话不受影响', async () => {
    const { rt, runs, send } = await setup()
    const rounds: string[] = []
    for (let i = 0; i < 5; i++) {
      send(`[代码台:小时钟/main.js]\n${F}js\nfix${i}()\n${F}`)
      await tick()
      const ev = rt.takeDeskEvent('chat-1')
      rounds.push(ev ? (ev.prompt.match(/第 (\d)\/3 轮/)?.[1] ?? '?') : '-')
    }
    expect(runs).toHaveLength(5)
    expect(rounds).toEqual(['1', '2', '3', '-', '-'])
    send(`[代码台:小时钟/main.js]\n${F}js\nother()\n${F}`, 'chat-2')
    await tick()
    expect(rt.takeDeskEvent('chat-2')?.prompt).toContain('第 1/3 轮')
    expect(rt.queueHerTest('1', 'chat-1', { status: 'error', errors: 1, logs: [{ level: 'error', text: 'x' }] })).toBe(true)
    expect(rt.takeDeskEvent('chat-1')?.prompt).toContain('交给他测试')
    send(`[代码台:小时钟/main.js]\n${F}js\nagain()\n${F}`)
    await tick()
    expect(rt.takeDeskEvent('chat-1')?.prompt).toContain('第 1/3 轮')
  })

  it('频率保护：一个对话 30 分钟最多自动运行 6 次（超了代码照样存）；查看最多 4 次', async () => {
    const { store, rt, runs, send } = await setup()
    for (let i = 0; i < 8; i++) {
      send(`[代码台:p${i}/main.js]\n${F}js\np${i}()\n${F}`)
      await tick()
      rt.takeDeskEvent('chat-1')
    }
    expect(runs).toHaveLength(6)
    expect(store.useCodeDeskStore.getState().projects).toHaveLength(8)
    const views: (string | null)[] = []
    for (let i = 0; i < 6; i++) {
      expect(send(`[代码台:查看|p${i}]`)).toMatchObject({ kind: 'view' })
      views.push(rt.takeDeskEvent('chat-1')?.label ?? null)
    }
    expect(views.filter(Boolean)).toHaveLength(4)
    expect(views[0]).toBe('他打开了代码台里的「p0」')
    expect(runs).toHaveLength(6)
  })

  it('查看：源码交还给他；只看一个文件；找不到的项目也告诉他；写了同一个项目就不再另发查看', async () => {
    const { rt, send } = await setup()
    send(`[代码台:惟惟的星图/index.html]\n${F}html\n<canvas></canvas>\n${F}\n[代码台:惟惟的星图/data.json]\n${F}json\n[1]\n${F}`)
    await tick()
    rt.takeDeskEvent('chat-1')
    send('[代码台:查看|惟惟的星图/data.json]')
    const v = rt.takeDeskEvent('chat-1')!
    expect(v.prompt).toContain('data.json 的源码')
    expect(v.prompt).toContain('[1]')
    expect(v.prompt).not.toContain('<canvas>')
    send('[代码台:查看|没有这个]')
    expect(rt.takeDeskEvent('chat-1')?.prompt).toContain('不存在')
    send(`[代码台:查看|惟惟的星图]\n[代码台:惟惟的星图/main.js]\n${F}js\ngo()\n${F}`)
    await tick()
    const ev = rt.takeDeskEvent('chat-1')!
    expect(ev.prompt).toContain('自动回传')
    expect(ev.prompt).not.toContain('你打开了项目')
  })

  it('交付 → 她收下 / 退回 + 批注 → 他在提示词里看到；关掉「允许他自己用」不放主动那段，标记照样生效', async () => {
    const { store, rt, lib, runs, send } = await setup()
    send(`[代码台:时间胶囊/index.html]\n${F}html\n<p>\n${F}`)
    await tick()
    expect(send('[代码台:交付|时间胶囊|给一年后的你]')).toMatchObject({ kind: 'deliver' })
    store.useCodeDeskStore.getState().markSeen('1')
    expect(lib.deskBadgeCount(store.useCodeDeskStore.getState())).toBe(1)
    store.useCodeDeskStore.getState().review('1', 'returned', '想要能写好几封')
    expect(lib.deskBadgeCount(store.useCodeDeskStore.getState())).toBe(0)
    expect(store.codeDeskPromptForChat()).toContain('她的批注：想要能写好几封')
    expect(store.codeDeskPromptForChat()).toContain('不必等她开口')
    store.useCodeDeskStore.getState().updateSettings({ allowHim: false })
    const p = store.codeDeskPromptForChat()
    expect(p).toContain('【他的代码台】')
    expect(p).not.toContain('不必等她开口')
    send(`[代码台:时间胶囊/main.js]\n${F}js\na()\n${F}`)
    await tick()
    expect(runs).toHaveLength(2)
    expect(rt.queueHerTest('1', 'chat-1', { status: 'ok', errors: 0, logs: [] })).toBe(true)
  })

  it('读回大仓库之前：不写盘、标记不生效、提示词不放', async () => {
    await freshEnv()
    localStorage.setItem(KEY, JSON.stringify(`idb:state:${KEY}`))
    const store = await import('./codeDeskStore')
    const rt = await import('@/lib/codeDeskRuntime')
    expect(rt.handleDeskOpsFromReply([{ op: 'write', project: 'a', files: [{ path: 'main.js', content: '1' }] }], 'c')).toBeNull()
    expect(store.codeDeskPromptForChat()).toBe('')
    store.useCodeDeskStore.getState().updateSettings({ allowHim: false })
    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    const { idbGet } = await import('@/lib/idb')
    expect((await idbGet(`state:${KEY}`)) ?? null).toBeNull()
  })

  it('她的编辑、文件增删、快照恢复；整包备份带上（多文件、快照、状态批注、运行状态、开关、字号），恢复后读得回来', async () => {
    const { store, send } = await setup()
    const st = () => store.useCodeDeskStore.getState()
    const created = st().createProject('她的页面', [{ path: 'index.html', content: '<p>1</p>' }])
    expect(created.project?.id).toBe('1')
    expect(st().createProject('她的页面').reason).toBe('duplicate')
    st().editFile('1', 'index.html', '<p>2</p>', Date.now() + 200_000)
    expect(st().addFile('1', 'data.json').path).toBe('data.json')
    expect(st().renameFile('1', 'data.json', 'stars.json').path).toBe('stars.json')
    send(`[代码台:她的页面/style.css]\n${F}css\np{color:red}\n${F}`)
    await tick()
    const snaps = st().projects[0].snapshots
    expect(snaps[0]).toMatchObject({ author: 'him', reason: 'run' })
    st().restore('1', snaps[snaps.length - 1].id)
    expect(st().projects[0].files).toEqual([{ path: 'index.html', content: '<p>1</p>' }])
    send('[代码台:交付|她的页面|帮你加了颜色]')
    st().review('1', 'accepted', '收下啦')
    st().updateSettings({ allowHim: false, fontSize: 17 })
    const { buildFullBackup } = await import('@/api/backup')
    const backup = await buildFullBackup(false)
    expect(backup.store[KEY]).toBe(`idb:state:${KEY}`)
    expect(JSON.stringify(backup.idb)).toContain('p{color:red}')

    await freshEnv()
    const { applyFullBackup } = await import('@/api/backup')
    await applyFullBackup(JSON.parse(JSON.stringify(backup)))
    const fresh = await import('./codeDeskStore')
    await fresh.hydrateCodeDeskStore()
    const s = fresh.useCodeDeskStore.getState()
    expect(s.projects).toHaveLength(1)
    expect(s.projects[0]).toMatchObject({ name: '她的页面', status: 'accepted', herNote: '收下啦', deliveryNote: '帮你加了颜色' })
    expect(s.projects[0].snapshots.length).toBeGreaterThanOrEqual(3)
    expect(s.projects[0].snapshots.some((x) => x.files.some((f) => f.path === 'style.css'))).toBe(true)
    expect(s.projects[0].lastRun?.status).toBe('error')
    expect(s.settings).toEqual({ allowHim: false, fontSize: 17 })
    expect(s.nextId).toBe(2)
  })
})
