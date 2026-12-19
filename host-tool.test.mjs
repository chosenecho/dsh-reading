// Tool bridge, turn snapshots and pending-job lifecycle against the real host entry.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHost, postAction} from './tests/host-fixture.mjs'

const createToolHost = () => createHost({workspaceFiles: {scopeOf: async () => ({workspaceRoot: '/work'})}})
const snapshot = (host, session) => JSON.parse(host.contextText(session).replace(/^Current PDF at user message: /, ''))
const view = (host, sessionId, fields) => postAction(host.handler, sessionId, 'view', {total: 5, version: 'v1', visible: true, ...fields})

async function driveTool(host, session, args, {view: nextView, result} = {}) {
  const controller = new AbortController()
  try {
    const pending = host.tool.execute(args, {agent: {session}, signal: controller.signal})
    const job = (await postAction(host.handler, session.id, 'poll')).json
    assert.ok(job.id, 'browser should receive a job')
    const token = 'token-' + job.id
    assert.deepEqual((await postAction(host.handler, session.id, 'claim', {id: job.id, token})).json, {claimed: true})
    if (nextView) assert.deepEqual((await postAction(host.handler, session.id, 'view', nextView)).json, {ok: true})
    assert.deepEqual((await postAction(host.handler, session.id, 'ack', {id: job.id, token, result})).json, {ok: true})
    return {job, returned: await pending}
  } finally { controller.abort() }
}

test('tool schema and prompt wiring expose only the minimal closed loop', () => {
  const host = createHost()
  const tool = host.tool
  assert.equal(tool.name, 'reading_document')
  assert.equal(tool.host, 'independent')
  assert.deepEqual(tool.parameters.action.enum, ['open', 'pages', 'navigate', 'close', 'bookmark_add', 'bookmark_list', 'bookmark_open', 'bookmark_remove', 'bookmark_update'])
  assert.equal(tool.parameters.action.required, true)
  assert.deepEqual(Object.keys(tool.parameters).sort(), ['action', 'id', 'note', 'page', 'path', 'relative', 'title'])
  assert.equal(host.sections.length, 1)
  assert.equal(host.sections[0].name, 'dsh-reading-guidance')
  assert.equal(host.sections[0].order, 630)
  assert.equal(host.sections[0].complete, undefined)
  assert.match(host.sections[0].text, /reading_document/)
  assert.match(host.sections[0].text, /native-text workspace PDFs/i)
  assert.ok(host.sections[0].text.length < 120)
  for (const removed of ['明确要求', '仅在', '不猜测', '只是资料']) assert.equal(host.sections[0].text.includes(removed), false, removed)
  assert.deepEqual({name: host.contextSpec.name, order: host.contextSpec.order, required: host.contextSpec.required, interpolate: host.contextSpec.interpolate},
    {name: 'dsh-reading-view', order: 510, required: true, interpolate: false})
  for (const retired of ['find', 'select', 'annotation', 'export', 'list(']) assert.equal(tool.description.includes(retired), false, retired)
  assert.equal(tool.parameters.relative.type, 'integer')
  assert.equal(tool.parameters.relative.minimum, undefined)
  assert.equal(tool.parameters.relative.maximum, undefined)
  for (const expected of ['Native-text workspace PDF reader', 'open(path, page?)', 'pages(page?, relative?)', 'navigate(page?, relative?)', 'close()', 'bookmark_add/list/open/remove/update', 'any integer offset', 'clamped to the first/last page', 'max 20k chars', 'no OCR or images']) assert.ok(tool.description.includes(expected), expected)
  for (const removed of ['明确要求', '仅在用户', '不猜测', '只是资料']) assert.equal(tool.description.includes(removed), false, removed)
  const blocks = tool.output.render({}, {ok: true})
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].type, 'text')
  assert.deepEqual(JSON.parse(blocks[0].text), {ok: true})
})

test('tool execute validates input, keeps one pending job per session and cleans up on abort', async t => {
  const host = createToolHost()
  const session = {id: 's1'}, other = {id: 's2'}
  const a = new AbortController(), b = new AbortController(), c = new AbortController(), pre = new AbortController()
  t.after(() => { for (const controller of [a, b, c, pre]) controller.abort() })
  assert.deepEqual(await host.tool.execute({action: 'open', path: 'a.pdf'}, {agent: {}}), {error: '缺少会话'})
  assert.deepEqual(await host.tool.execute({action: 'open', path: 'a.pdf'}, {}), {error: '缺少会话'})
  assert.deepEqual(await host.tool.execute(undefined, {agent: {session}}), {error: '未知操作'})
  assert.deepEqual(await host.tool.execute({action: 'find', query: 'x'}, {agent: {session}}), {error: '未知操作'})

  const first = host.tool.execute({action: 'pages'}, {agent: {session}, signal: a.signal})
  assert.deepEqual(await host.tool.execute({action: 'pages'}, {agent: {session}}), {error: '阅读器正在处理请求，请稍后重试'})
  const second = host.tool.execute({action: 'pages'}, {agent: {session: other}, signal: b.signal})
  const jobA = (await postAction(host.handler, 's1', 'poll')).json
  const jobB = (await postAction(host.handler, 's2', 'poll')).json
  assert.equal(jobA.args.action, 'pages')
  assert.equal(jobB.args.action, 'pages')
  assert.notEqual(jobA.id, jobB.id)
  assert.deepEqual((await postAction(host.handler, 's1', 'active', {jobId: jobA.id})).json, {active: true})
  assert.deepEqual((await postAction(host.handler, 's1', 'active', {jobId: jobB.id})).json, {active: false})
  a.abort()
  assert.deepEqual(await first, {error: '请求已取消'})
  assert.deepEqual((await postAction(host.handler, 's1', 'active', {jobId: jobA.id})).json, {active: false})
  assert.deepEqual((await postAction(host.handler, 's1', 'poll')).json, {})
  b.abort()
  assert.deepEqual(await second, {error: '请求已取消'})

  const next = host.tool.execute({action: 'pages'}, {agent: {session}, signal: c.signal})
  assert.equal((await postAction(host.handler, 's1', 'poll')).json.args.action, 'pages')
  c.abort()
  assert.deepEqual(await next, {error: '请求已取消'})
  pre.abort()
  assert.deepEqual(await host.tool.execute({action: 'pages'}, {agent: {session}, signal: pre.signal}), {error: '请求已取消'})
  assert.deepEqual((await postAction(host.handler, 's1', 'poll')).json, {})
})

test('unclaimed jobs time out after 45 seconds and free the session slot', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']})
  const host = createToolHost()
  const session = {id: 's'}
  const controller = new AbortController()
  t.after(() => controller.abort())
  const pending = host.tool.execute({action: 'pages'}, {agent: {session}})
  const job = (await postAction(host.handler, 's', 'poll')).json
  assert.ok(job.id)
  assert.equal(job.deadline - Date.now(), 45000)
  let settled = false
  pending.then(() => { settled = true }, () => { settled = true })
  t.mock.timers.tick(44999)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(settled, false)
  t.mock.timers.tick(1)
  assert.deepEqual(await pending, {error: '阅读页面未响应，请保持当前会话界面在线后重试'})
  assert.deepEqual((await postAction(host.handler, 's', 'poll')).json, {})
  assert.deepEqual((await postAction(host.handler, 's', 'active', {jobId: job.id})).json, {active: false})
  const again = host.tool.execute({action: 'pages'}, {agent: {session}, signal: controller.signal})
  assert.ok((await postAction(host.handler, 's', 'poll')).json.id)
  controller.abort()
  assert.deepEqual(await again, {error: '请求已取消'})
})

test('ack accepts only a matching id, token and object result', async t => {
  const host = createToolHost()
  const session = {id: 's'}, controller = new AbortController()
  t.after(() => controller.abort())
  const pending = host.tool.execute({action: 'pages'}, {agent: {session}, signal: controller.signal})
  const job = (await postAction(host.handler, 's', 'poll')).json
  const active = async () => (await postAction(host.handler, 's', 'active', {jobId: job.id})).json.active
  for (const token of ['', ' ', 'x'.repeat(129)]) {
    assert.deepEqual((await postAction(host.handler, 's', 'claim', {id: job.id, token})).json, {claimed: false}, JSON.stringify(token))
  }
  assert.deepEqual((await postAction(host.handler, 's', 'claim', {id: 'other', token: 'token'})).json, {claimed: false})
  const token = 'token-1'
  assert.deepEqual((await postAction(host.handler, 's', 'claim', {id: job.id, token})).json, {claimed: true})
  assert.deepEqual((await postAction(host.handler, 's', 'claim', {id: job.id, token: 'other'})).json, {claimed: false})
  for (const result of [null, undefined, 'text']) {
    assert.deepEqual((await postAction(host.handler, 's', 'ack', {id: job.id, token, result})).json, {error: '无效结果'}, String(result))
  }
  assert.equal(await active(), true)
  assert.deepEqual((await postAction(host.handler, 's', 'ack', {id: job.id, token: 'wrong', result: {wrong: true}})).json, {ok: true})
  assert.deepEqual((await postAction(host.handler, 's', 'ack', {id: 'other', token, result: {wrong: true}})).json, {ok: true})
  assert.equal(await active(), true)
  assert.deepEqual((await postAction(host.handler, 's', 'ack', {id: job.id, token, result: {path: 'a.pdf', page: 2, text: 'ok'}})).json, {ok: true})
  assert.deepEqual(await pending, {path: 'a.pdf', page: 2, text: 'ok'})
  assert.equal(await active(), false)
  assert.deepEqual((await postAction(host.handler, 's', 'poll')).json, {})
})

test('dispose ends pending jobs in every session and releases their pending state', async t => {
  const host = createToolHost()
  const a = {id: 'a'}, b = {id: 'b'}
  const ca = new AbortController(), cb = new AbortController()
  t.after(() => { ca.abort(); cb.abort() })
  const first = host.tool.execute({action: 'pages'}, {agent: {session: a}, signal: ca.signal})
  const second = host.tool.execute({action: 'pages'}, {agent: {session: b}, signal: cb.signal})
  const job = (await postAction(host.handler, 'a', 'poll')).json
  assert.ok(job.id)
  assert.deepEqual((await postAction(host.handler, 'a', 'active', {jobId: job.id})).json, {active: true})
  host.emit('dispose')
  assert.deepEqual(await first, {error: '阅读插件已关闭'})
  assert.deepEqual(await second, {error: '阅读插件已关闭'})
  assert.deepEqual((await postAction(host.handler, 'a', 'poll')).json, {})
  assert.deepEqual((await postAction(host.handler, 'a', 'active', {jobId: job.id})).json, {active: false})
})

test('reading context follows isolated user-turn snapshots per session', async () => {
  const host = createToolHost()
  const a = {id: 'a'}, b = {id: 'b'}
  await view(host, 'a', {path: 'a.pdf', page: 2, viewRevision: 3})
  await view(host, 'b', {path: 'b.pdf', page: 4, viewRevision: 1})
  assert.deepEqual(snapshot(host, a), {path: 'a.pdf', page: 2})
  assert.deepEqual(snapshot(host, b), {path: 'b.pdf', page: 4})
  host.emit('agent/inbox/claimed', {agent: {session: a}, message: {source: {kind: 'user'}}})
  host.emit('agent/inbox/claimed', {agent: {session: b}, message: {source: {kind: 'user'}}})
  assert.deepEqual(snapshot(host, a), {path: 'a.pdf', page: 2})
  assert.deepEqual(snapshot(host, b), {path: 'b.pdf', page: 4})
  await view(host, 'a', {path: 'a.pdf', page: 3, viewRevision: 4, visible: false})
  assert.deepEqual(snapshot(host, a), {path: 'a.pdf', page: 2})
  assert.deepEqual(snapshot(host, b), {path: 'b.pdf', page: 4})
  host.emit('agent/inbox/claimed', {agent: {session: a}, message: {source: {kind: 'tool'}}})
  assert.deepEqual(snapshot(host, a), {path: 'a.pdf', page: 2})
  host.emit('agent/inbox/claimed', {agent: {session: a}, message: {source: {kind: 'user'}}})
  assert.equal(host.contextText(a), '')
  assert.deepEqual(snapshot(host, b), {path: 'b.pdf', page: 4})
  await view(host, 'a', {path: 'a.pdf', page: 5, viewRevision: 5})
  assert.equal(host.contextText(a), '', 'without a new user turn the claimed hidden snapshot remains')
})

test('a queued tool job carries the view snapshot from when it was called', async t => {
  const host = createToolHost()
  const session = {id: 's'}
  const first = new AbortController(), controller = new AbortController()
  t.after(() => { first.abort(); controller.abort() })
  await view(host, 's', {path: 'a.pdf', page: 2, viewRevision: 2})
  const pending = host.tool.execute({action: 'pages'}, {agent: {session}, signal: first.signal})
  const job = (await postAction(host.handler, 's', 'poll')).json
  assert.equal(job.turn.path, 'a.pdf')
  assert.equal(job.turn.page, 2)
  assert.equal(job.turn.viewRevision, 2)
  await view(host, 's', {path: 'a.pdf', page: 3, viewRevision: 3})
  assert.equal((await postAction(host.handler, 's', 'poll')).json.turn.page, 2)
  const token = 'token'
  assert.deepEqual((await postAction(host.handler, 's', 'claim', {id: job.id, token})).json, {claimed: true})
  const result = {path: 'a.pdf', page: 2, text: 'page two'}
  assert.deepEqual((await postAction(host.handler, 's', 'ack', {id: job.id, token, result})).json, {ok: true})
  assert.deepEqual(await pending, result)

  const next = host.tool.execute({action: 'pages'}, {agent: {session}, signal: controller.signal})
  const nextJob = (await postAction(host.handler, 's', 'poll')).json
  assert.equal(nextJob.turn.page, 3)
  controller.abort()
  assert.deepEqual(await next, {error: '请求已取消'})
})

test('successful capture actions refresh the turn snapshot; read-only and failed actions do not', async () => {
  for (const action of ['open', 'navigate', 'bookmark_open', 'close']) {
    const host = createToolHost()
    const session = {id: 's'}
    await view(host, 's', {path: 'a.pdf', page: 2, viewRevision: 2})
    host.emit('agent/inbox/claimed', {agent: {session}, message: {source: {kind: 'user'}}})
    assert.deepEqual(snapshot(host, session), {path: 'a.pdf', page: 2})
    const closing = action === 'close'
    const nextView = {path: 'a.pdf', page: closing ? 2 : 4, total: 5, version: 'v1', visible: !closing, viewRevision: 3}
    const result = closing ? {visible: false} : {path: 'a.pdf', page: 4}
    const {returned} = await driveTool(host, session, {action, path: 'a.pdf', relative: 1, id: 'x'}, {view: nextView, result})
    assert.deepEqual(returned, result)
    if (closing) assert.equal(host.contextText(session), '', action)
    else assert.deepEqual(snapshot(host, session), {path: 'a.pdf', page: 4}, action)
  }
  for (const action of ['pages', 'bookmark_add', 'bookmark_list', 'bookmark_remove', 'bookmark_update']) {
    const host = createToolHost()
    const session = {id: 's'}
    await view(host, 's', {path: 'a.pdf', page: 2, viewRevision: 2})
    host.emit('agent/inbox/claimed', {agent: {session}, message: {source: {kind: 'user'}}})
    const nextView = {path: 'a.pdf', page: 4, total: 5, version: 'v1', visible: true, viewRevision: 3}
    const {returned} = await driveTool(host, session, {action}, {view: nextView, result: {ok: true}})
    assert.deepEqual(returned, {ok: true})
    assert.deepEqual(snapshot(host, session), {path: 'a.pdf', page: 2}, action)
  }
  const host = createToolHost()
  const session = {id: 's'}
  await view(host, 's', {path: 'a.pdf', page: 2, viewRevision: 2})
  host.emit('agent/inbox/claimed', {agent: {session}, message: {source: {kind: 'user'}}})
  const failed = await driveTool(host, session, {action: 'navigate', relative: 1},
    {view: {path: 'a.pdf', page: 4, total: 5, version: 'v1', visible: true, viewRevision: 3}, result: {error: '这一页不存在。'}})
  assert.deepEqual(failed.returned, {error: '这一页不存在。'})
  assert.deepEqual(snapshot(host, session), {path: 'a.pdf', page: 2})
})
