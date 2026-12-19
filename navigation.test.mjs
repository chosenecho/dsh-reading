import {strict as assert} from 'node:assert'
import {test} from 'node:test'
import {createReaderModel,readPageText} from './navigation.mjs'

function makeDoc(numPages = 5, {labels = [], texts = []} = {}) {
  function page(n) {
    const value = texts[n - 1]
    const items = value === undefined ? [{str: 'Page ' + n + ' text'}]
      : typeof value === 'string' ? value.split('').map(ch => ch === '\n' ? {str: '', hasEOL: true} : {str: ch})
      : value
    return {async getTextContent() { return {items} }}
  }
  return {
    numPages, destroyCount: 0,
    async destroy() { this.destroyCount++ },
    async getPage(n) { if (!Number.isInteger(n) || n < 1 || n > numPages) throw Error('无效页码'); return page(n) },
    async getPageLabels() { return labels },
    async getOutline() { return [{title: 'Part', dest: [{ref: 1}], items: [{title: 'Sub', dest: 'later', items: []}]}] },
    async getDestination(name) { return name === 'later' ? [{ref: 2}] : null },
    async getPageIndex(ref) { return ref.ref === 1 ? 0 : ref.ref === 2 ? 2 : -1 },
  }
}

function setup({docs, call: caller, load: loader} = {}) {
  const calls = []
  const call = caller ? async (action, data) => { calls.push({action, data}); return caller(action, data) }
    : async (action, data) => { calls.push({action, data}); return {ok: true} }
  const load = loader || (async path => { const value = docs?.[path]; if (value instanceof Error) throw value; return {doc: value || makeDoc(5), version: path + 'v', path} })
  const m = createReaderModel({call, load})
  return {m, calls}
}
const views = calls => calls.filter(c => c.action === 'view').map(c => c.data)
const VIEW_KEYS = ['page', 'path', 'total', 'version', 'viewRevision', 'visible']

test('open: explicit page, same-path reopen keeps the current page, failures keep the old document', async () => {
  const a = makeDoc(5), b = makeDoc(5), docs = {'a.pdf': a, 'b.pdf': b}
  let fail = false, shown = 0
  const {m, calls} = setup({load: async path => { if (fail && path === 'b.pdf') throw Error('offline'); return {doc: docs[path], version: path + 'v', path} }})
  await m.open('a.pdf', () => shown++)
  assert.equal(m.snapshot().page, 1)
  assert.equal(m.snapshot().visible, true)
  assert.equal(m.snapshot().total, 5)
  assert.equal(m.snapshot().version, 'a.pdfv')
  assert.equal(shown, 1)
  const opened = await m.run({action: 'open', path: 'a.pdf', page: 4}, {}, () => shown++)
  assert.deepEqual(opened, {path: 'a.pdf', page: 4})
  assert.equal(m.snapshot().page, 4)
  assert.equal(shown, 2)
  await m.locate(2)
  await m.open('a.pdf', () => shown++)
  assert.equal(m.snapshot().page, 2)
  const before = m.doc()
  fail = true
  await assert.rejects(m.open('b.pdf'), /offline/)
  assert.equal(m.doc(), before)
  assert.equal(m.snapshot().path, 'a.pdf')
  assert.equal(m.snapshot().page, 2)
  assert.equal(m.snapshot().visible, true)
  assert.match(m.snapshot().status, /offline/)
  fail = false
  await assert.rejects(m.open('b.pdf', () => {}, 99, {strictPage: true}), /有效文件页序/)
  assert.equal(m.doc(), before)
  assert.equal(m.snapshot().path, 'a.pdf')
  assert.equal(m.snapshot().page, 2)
  assert.ok(views(calls).length >= 3)
  for (const view of views(calls)) assert.deepEqual(Object.keys(view).sort(), VIEW_KEYS)
})

test('pages reads the message-time page, resolves relative offsets with clamping, and never moves the view', async () => {
  const {m, calls} = setup()
  await m.open('a.pdf'); await m.locate(2)
  const turn = m.snapshot()
  await m.locate(3)
  const revision = m.snapshot().viewRevision, syncs = views(calls).length
  const result = await m.run({action: 'pages'}, turn, () => {}, () => true, 'job-1')
  assert.deepEqual(result, {path: 'a.pdf', page: 2, text: 'Page 2 text'})
  assert.deepEqual(Object.keys(result).sort(), ['page', 'path', 'text'])
  assert.equal(m.snapshot().page, 3)
  assert.equal(m.snapshot().viewRevision, revision)
  assert.equal(views(calls).length, syncs)
  assert.equal((await m.run({action: 'pages', relative: 1}, turn)).page, 3)
  assert.equal((await m.run({action: 'pages', relative: -1}, turn)).page, 1)
  assert.equal((await m.run({action: 'pages', relative: 0}, turn)).page, 2)
  assert.equal((await m.run({action: 'pages', relative: 100}, turn)).page, 5)
  assert.equal((await m.run({action: 'pages', relative: -100}, turn)).page, 1)
  assert.equal((await m.run({action: 'pages', relative: Number.MAX_SAFE_INTEGER}, turn)).page, 5)
  assert.equal((await m.run({action: 'pages', relative: -Number.MAX_SAFE_INTEGER}, turn)).page, 1)
  assert.equal((await m.run({action: 'pages', page: 4}, turn)).page, 4)
  assert.equal((await m.run({action: 'pages', path: 'a.pdf', page: 1}, turn)).page, 1)
  assert.equal(m.snapshot().page, 3)
  await assert.rejects(m.run({action: 'pages', page: 2, relative: 1}, turn), /不能同时/)
  await assert.rejects(m.run({action: 'pages', page: 99}, turn), e => { assert.match(e.message, /这一页不存在/); assert.doesNotMatch(e.message, /5/); return true })
  assert.equal(m.snapshot().page, 3)
})

test('pages and navigate refuse a path naming another document', async () => {
  const {m, calls} = setup()
  await m.open('a.pdf'); await m.locate(2)
  const turn = m.snapshot()
  const syncs = views(calls).length
  await assert.rejects(m.run({action: 'pages', path: 'b.pdf', page: 1}, turn, () => {}, () => true, 'job-p'), /目标已切换/)
  await assert.rejects(m.run({action: 'navigate', path: 'b.pdf', relative: 1}, turn, () => {}, () => true, 'job-n'), /目标已切换/)
  assert.equal(m.snapshot().page, 2)
  assert.equal(m.snapshot().path, 'a.pdf')
  assert.equal(views(calls).length, syncs)
  const moved = await m.run({action: 'navigate', path: 'a.pdf', relative: 1}, turn)
  assert.equal(moved.page, 3)
  assert.equal(m.snapshot().page, 3)
})

test('pages and navigate reject stale turn paths/versions and invalid page arguments', async () => {
  const {m} = setup()
  await m.open('a.pdf'); await m.locate(2)
  const good = m.snapshot()
  for (const bad of [{...good, path: 'b.pdf'}, {...good, version: 'old'}]) {
    await assert.rejects(m.run({action: 'pages'}, bad), /目标已切换/)
    await assert.rejects(m.run({action: 'navigate', relative: 1}, bad), /目标已切换/)
  }
  for (const [args, pattern] of [
    [{page: 0}, /这一页不存在/], [{page: 6}, /这一页不存在/], [{page: 1.5}, /有效的文件页序/],
    [{relative: 0.5}, /relative 必须是整数/],
  ]) {
    await assert.rejects(m.run({action: 'pages', ...args}, good), pattern, JSON.stringify(args))
  }
  for (const [args, pattern] of [
    [{}, /请指定/], [{page: 1, relative: 1}, /不能同时/], [{page: 1.5}, /有效的文件页序/],
    [{relative: 0.5}, /relative 必须是整数/],
    [{page: 0}, /这一页不存在/], [{page: 6}, /这一页不存在/],
  ]) {
    await assert.rejects(m.run({action: 'navigate', ...args}, good), pattern, JSON.stringify(args))
  }
  assert.equal(m.snapshot().page, 2)
  await m.locate(5)
  assert.equal((await m.run({action: 'navigate', relative: 1}, m.snapshot())).page, 5)
  assert.equal(m.snapshot().page, 5)
})

test('pages extracts plain text only: EOL handling, 20000-char cap and an empty-layer error', async () => {
  const doc = makeDoc(5, {texts: [[], [{str: 'Hello'}, {str: 'world', hasEOL: true}, {str: 'next'}], [{str: 'a'.repeat(20010)}]]})
  const {m} = setup({load: async () => ({doc, version: 'v', path: 'a.pdf'})})
  await m.open('a.pdf')
  assert.deepEqual(await m.run({action: 'pages', page: 2}, m.snapshot()), {path: 'a.pdf', page: 2, text: 'Hello world\nnext'})
  const long = await m.run({action: 'pages', page: 3}, m.snapshot())
  assert.equal(long.truncated, true)
  assert.equal(long.text.length, 20000)
  assert.equal(long.text, 'a'.repeat(20000))
  assert.deepEqual(Object.keys(long).sort(), ['page', 'path', 'text', 'truncated'])
  await assert.rejects(m.run({action: 'pages', page: 1}, m.snapshot()), /只支持文字型 PDF/)
  await assert.rejects(readPageText(doc, 1), /只支持文字型 PDF/)
})

test('readPageText only flags truncation past the limit, trims whitespace, and rejects whitespace-only pages', async () => {
  const doc = makeDoc(4, {texts: [
    [{str: 'a'.repeat(19999)}],
    [{str: 'b'.repeat(20000)}],
    [{str: 'c'.repeat(19998) + '   '}, {str: 'tail'}],
    [{str: '  \n\t '}],
  ]})
  assert.deepEqual(await readPageText(doc, 1), {text: 'a'.repeat(19999), truncated: false})
  assert.deepEqual(await readPageText(doc, 2), {text: 'b'.repeat(20000), truncated: true})
  assert.deepEqual(await readPageText(doc, 3), {text: 'c'.repeat(19998), truncated: true})
  await assert.rejects(readPageText(doc, 4), /只支持文字型 PDF/)
})

test('retired and unknown actions are rejected without touching the view', async () => {
  const {m, calls} = setup()
  await m.open('a.pdf'); await m.locate(2)
  const before = m.snapshot(), syncs = views(calls).length
  for (const args of [{action: 'find', query: 'x'}, {action: 'annotation_add', note: 'x'}, {action: 'export_status'}, {action: 'unknown'}]) {
    await assert.rejects(m.run(args, before), /未知的阅读操作/, args.action)
  }
  assert.equal(m.snapshot().page, 2)
  assert.equal(m.snapshot().viewRevision, before.viewRevision)
  assert.equal(views(calls).length, syncs)
})

test('navigate moves and syncs the view; relative offsets clamp at both ends; omitted targets are rejected', async () => {
  const {m, calls} = setup()
  await m.open('a.pdf')
  const moved = await m.run({action: 'navigate', relative: 1}, m.snapshot())
  assert.deepEqual(moved, {path: 'a.pdf', page: 2})
  assert.equal(m.snapshot().page, 2)
  assert.deepEqual(views(calls).at(-1), {path: 'a.pdf', page: 2, total: 5, version: 'a.pdfv', visible: true, viewRevision: m.snapshot().viewRevision})
  assert.deepEqual(await m.run({action: 'navigate', relative: 10}, m.snapshot()), {path: 'a.pdf', page: 5})
  assert.equal(m.snapshot().page, 5)
  assert.deepEqual(await m.run({action: 'navigate', relative: -100}, m.snapshot()), {path: 'a.pdf', page: 1})
  assert.equal(m.snapshot().page, 1)
  assert.deepEqual(await m.run({action: 'navigate', relative: Number.MAX_SAFE_INTEGER}, m.snapshot()), {path: 'a.pdf', page: 5})
  assert.equal(m.snapshot().page, 5)
  assert.deepEqual(await m.run({action: 'navigate', relative: -Number.MAX_SAFE_INTEGER}, m.snapshot()), {path: 'a.pdf', page: 1})
  assert.equal(m.snapshot().page, 1)
  await assert.rejects(m.run({action: 'navigate'}, m.snapshot()), /请指定/)
})

test('the tool revision guard rejects view-changing actions but exempts pages, bookmark_add and bookmark_list', async () => {
  const {m, calls} = setup()
  await m.open('a.pdf'); await m.locate(2)
  const stale = {...m.snapshot()}
  await m.locate(3)
  const before = m.snapshot(), syncs = views(calls).length
  for (const args of [
    {action: 'open', path: 'a.pdf', page: 1}, {action: 'close'}, {action: 'navigate', relative: -1},
    {action: 'bookmark_open', id: 'x'}, {action: 'bookmark_remove', id: 'x'}, {action: 'bookmark_update', id: 'x', title: 't'},
  ]) {
    await assert.rejects(m.run(args, stale, () => {}, () => true, 'job-stale'), /阅读位置已变化/, args.action)
  }
  assert.equal(m.snapshot().page, 3)
  assert.equal(m.snapshot().visible, true)
  assert.equal(m.snapshot().viewRevision, before.viewRevision)
  assert.equal(views(calls).length, syncs)
  assert.equal(calls.filter(c => c.action === 'bookmark').length, 0)

  const fromTurn = await m.run({action: 'pages'}, stale, () => {}, () => true, 'job-pages')
  assert.equal(fromTurn.page, 2)
  assert.equal(m.snapshot().page, 3)
  assert.deepEqual(await m.run({action: 'bookmark_add', title: 'saved'}, stale, () => {}, () => true, 'job-add'), {ok: true})
  assert.deepEqual(await m.run({action: 'bookmark_list'}, stale, () => {}, () => true, 'job-list'), {ok: true})
  const requests = calls.filter(c => c.action === 'bookmark')
  assert.equal(requests[0].data.args.action, 'bookmark_add')
  assert.equal(requests[0].data.view.page, 2)
  assert.equal(requests[0].data.jobId, 'job-add')
  assert.equal(requests[1].data.args.action, 'bookmark_list')
  assert.equal(requests[1].data.view.page, 2)
  assert.equal(requests[1].data.jobId, undefined)
  assert.equal(requests.at(-1).data.args.action, 'bookmark_list')
  assert.equal(m.snapshot().page, 3)
})

test('a user page change during an in-flight navigate rejects the stale tool result', async () => {
  let gateNext = false, release, reachedResolve
  const reached = new Promise(resolve => { reachedResolve = resolve })
  const call = async action => {
    if (action === 'view' && gateNext) {
      gateNext = false
      reachedResolve()
      await new Promise(resolve => { release = resolve })
    }
    return {ok: true}
  }
  const {m} = setup({call})
  await m.open('a.pdf'); await m.locate(2)
  gateNext = true
  const pending = m.run({action: 'navigate', relative: 1}, m.snapshot(), () => {}, () => true, 'job-nav')
  await reached
  const userMove = m.locate(4)
  release()
  await assert.rejects(pending, /目标已切换/)
  await userMove
  assert.equal(m.snapshot().page, 4)
  assert.equal(m.snapshot().syncStatus, 'saved')
})

test('close hides the view without destroying the document; reveal returns to the same page', async () => {
  const {m} = setup()
  await m.open('a.pdf'); await m.locate(3)
  const doc = m.doc(), turn = m.snapshot(), revision = m.snapshot().viewRevision
  await m.close()
  assert.equal(m.snapshot().visible, false)
  assert.equal(m.snapshot().page, 3)
  assert.equal(m.doc(), doc)
  assert.equal(doc.destroyCount, 0)
  assert.ok(m.snapshot().viewRevision > revision)
  await assert.rejects(m.run({action: 'pages'}, turn, () => {}, () => true, 'job-5'), /请先打开 PDF/)
  await assert.rejects(m.run({action: 'navigate', relative: 1}, turn), /请先打开 PDF/)
  await m.reveal()
  assert.equal(m.snapshot().visible, true)
  assert.equal(m.snapshot().page, 3)
  assert.equal(m.doc(), doc)
  const reopened = m.snapshot().viewRevision
  const result = await m.run({action: 'close'})
  assert.deepEqual(result, {visible: false})
  assert.equal(m.snapshot().visible, false)
  assert.ok(m.snapshot().viewRevision > reopened)
  await m.reveal()
  assert.equal(m.snapshot().visible, true)
  assert.equal(m.snapshot().page, 3)
  assert.equal(m.doc(), doc)
})

test('a newer open cancels and disposes the stale load without replacing the active view', async () => {
  let release
  const oldDoc = makeDoc(2), newDoc = makeDoc(2)
  const load = path => path === 'old.pdf' ? new Promise(resolve => { release = () => resolve({doc: oldDoc, version: '1', path}) }) : Promise.resolve({doc: newDoc, version: '2', path})
  const {m} = setup({load})
  const pending = m.open('old.pdf')
  await new Promise(resolve => setTimeout(resolve, 0))
  await m.open('new.pdf')
  release()
  await assert.rejects(pending, /取消或目标已切换/)
  assert.equal(m.snapshot().path, 'new.pdf')
  assert.equal(m.doc(), newDoc)
  assert.equal(oldDoc.destroyCount, 1)
})

test('an expired job or cancelOpen discards a late open without revealing or replacing the active document', async () => {
  let release, current = true, shown = 0
  const late = makeDoc(2), active = makeDoc(2)
  const {m} = setup({load: path => path === 'late.pdf'
    ? new Promise(resolve => { release = () => resolve({doc: late, version: '2', path}) })
    : Promise.resolve({doc: active, version: '1', path})})
  await m.open('a.pdf')
  const pending = m.run({action: 'open', path: 'late.pdf'}, {}, () => shown++, () => current)
  current = false
  release()
  await assert.rejects(pending, /取消或目标已切换/)
  assert.equal(m.doc(), active)
  assert.equal(m.snapshot().path, 'a.pdf')
  assert.equal(m.snapshot().page, 1)
  assert.equal(m.snapshot().visible, true)
  assert.equal(shown, 0)
  assert.equal(late.destroyCount, 1)

  let releaseSlow
  const slow = makeDoc(2)
  const second = setup({load: path => path === 'slow.pdf'
    ? new Promise(resolve => { releaseSlow = () => resolve({doc: slow, version: '2', path}) })
    : Promise.resolve({doc: active, version: '1', path})})
  await second.m.open('a.pdf')
  const old = second.m.doc()
  const opening = second.m.open('slow.pdf')
  second.m.cancelOpen()
  assert.equal(second.m.snapshot().loading, false)
  assert.equal(second.m.snapshot().status, '')
  releaseSlow()
  await assert.rejects(opening, /取消或目标已切换/)
  assert.equal(second.m.doc(), old)
  assert.equal(second.m.snapshot().path, 'a.pdf')
  assert.equal(second.m.snapshot().visible, true)
  assert.equal(second.m.snapshot().loading, false)
  assert.equal(slow.destroyCount, 1)
})

test('bookmarks: add uses the turn page and refreshes the list; open can jump to another file', async () => {
  const docs = {'a.pdf': makeDoc(5), 'b.pdf': makeDoc(5)}, requests = []
  const call = async (action, data) => {
    requests.push({action, data})
    if (action !== 'bookmark') return {ok: true}
    if (data.args.action === 'bookmark_add') return {path: 'a.pdf', bookmark: {id: 'x', path: 'a.pdf', page: data.view.page, title: 'saved'}}
    if (data.args.action === 'bookmark_list') return {path: data.args.path, bookmarks: [{id: 'x', page: data.view.page, title: 'saved'}]}
    if (data.args.action === 'bookmark_open') return {path: 'b.pdf', bookmark: {id: 'y', path: 'b.pdf', page: 4, title: 'other'}}
    return {path: data.args.path}
  }
  const {m} = setup({docs, call})
  await m.open('a.pdf'); await m.locate(2)
  const turn = m.snapshot()
  await m.locate(3)
  const added = await m.run({action: 'bookmark_add', title: 'saved'}, turn, () => {}, () => true, 'job-6')
  assert.equal(added.bookmark.page, 2)
  const add = requests.find(r => r.data?.args?.action === 'bookmark_add')
  assert.equal(add.data.view.page, 2)
  assert.equal(add.data.jobId, 'job-6')
  assert.equal(requests.find(r => r.data?.args?.action === 'bookmark_list').data.view.page, 2)
  assert.equal(m.snapshot().page, 3)
  assert.equal(m.snapshot().bookmarks[0].page, 2)
  let shown = 0
  const opened = await m.run({action: 'bookmark_open', id: 'y'}, m.snapshot(), () => shown++)
  assert.equal(opened.bookmark.page, 4)
  assert.equal(m.snapshot().path, 'b.pdf')
  assert.equal(m.snapshot().page, 4)
  assert.equal(m.snapshot().visible, true)
  assert.equal(shown, 1)
})

test('bookmark_open locates within the same document without reloading it', async () => {
  const docs = {'a.pdf': makeDoc(5)}, requests = []
  let loads = 0, shown = 0
  const call = async (action, data) => {
    requests.push({action, data})
    if (action !== 'bookmark') return {ok: true}
    if (data.args.action === 'bookmark_open') return {path: 'a.pdf', bookmark: {id: 'x', path: 'a.pdf', page: 4, title: 'saved'}}
    return {ok: true}
  }
  const load = async path => { loads++; return {doc: docs[path], version: path + 'v', path} }
  const {m} = setup({call, load})
  await m.open('a.pdf'); await m.locate(2)
  const doc = m.doc(), before = m.snapshot().viewRevision
  const result = await m.run({action: 'bookmark_open', id: 'x'}, m.snapshot(), () => shown++)
  assert.equal(result.bookmark.page, 4)
  assert.equal(m.snapshot().page, 4)
  assert.equal(m.snapshot().visible, true)
  assert.equal(m.doc(), doc)
  assert.equal(loads, 1)
  assert.equal(shown, 0)
  assert.ok(m.snapshot().viewRevision > before)
  assert.match(m.snapshot().locationNotice, /已定位到书签 saved/)
  assert.equal(views(requests).at(-1).page, 4)
  assert.equal(requests.filter(r => r.action === 'bookmark').length, 1)
})

test('a failed bookmark list refresh keeps the saved result and reports a visible status', async () => {
  let listFails = false
  const call = async (action, data) => {
    if (action !== 'bookmark') return {ok: true}
    if (data.args.action === 'bookmark_add') return {path: 'a.pdf', bookmark: {id: 'x', path: 'a.pdf', page: data.view.page, title: 'saved'}}
    if (data.args.action === 'bookmark_list') {
      if (listFails) throw Error('list offline')
      return {path: 'a.pdf', bookmarks: [{id: 'x', path: 'a.pdf', page: data.view.page, title: 'saved'}]}
    }
    return {ok: true}
  }
  const {m} = setup({call})
  await m.open('a.pdf'); await m.locate(2)
  const turn = m.snapshot()
  const first = await m.run({action: 'bookmark_add', title: 'saved'}, turn)
  assert.equal(first.bookmark.id, 'x')
  assert.equal(m.snapshot().bookmarks[0].title, 'saved')
  listFails = true
  const saved = await m.run({action: 'bookmark_add', title: 'again'}, turn)
  assert.equal(saved.bookmark.id, 'x')
  assert.equal(m.snapshot().status, '书签已保存，列表刷新失败，请重新打开书签面板。')
  assert.equal(m.snapshot().page, 2)
  assert.equal(m.snapshot().visible, true)
})

test('bookmark_open is rejected when the user moves pages while the request is pending', async () => {
  let release, enteredResolve
  const entered = new Promise(resolve => { enteredResolve = resolve })
  const call = async (action, data) => {
    if (action === 'bookmark' && data.args.action === 'bookmark_open') {
      enteredResolve()
      await new Promise(resolve => { release = resolve })
      return {path: 'a.pdf', bookmark: {id: 'x', path: 'a.pdf', page: 4, title: 'saved'}}
    }
    return {ok: true}
  }
  const {m} = setup({call})
  await m.open('a.pdf'); await m.locate(2)
  const pending = m.run({action: 'bookmark_open', id: 'x'}, m.snapshot(), () => {}, () => true, 'job-b')
  await entered
  const userMove = m.locate(3)
  release()
  await assert.rejects(pending, /目标已切换/)
  await userMove
  assert.equal(m.snapshot().page, 3)
})

test('sync sends only whitelisted view fields, keeps local state on failure and retry recovers', async () => {
  let fail = true
  const sent = []
  const call = async (action, data) => {
    if (action === 'view') { sent.push(data); if (fail) throw Error('offline') }
    return {ok: true}
  }
  const {m} = setup({call})
  await assert.rejects(m.open('a.pdf'), /宿主视图同步失败/)
  assert.equal(m.snapshot().syncStatus, 'error')
  assert.equal(m.snapshot().syncError, '宿主视图同步失败（offline）')
  assert.equal(m.snapshot().status, '宿主视图同步失败（offline）')
  assert.equal(m.snapshot().visible, true)
  assert.equal(m.snapshot().path, 'a.pdf')
  assert.equal(m.snapshot().page, 1)
  const doc = m.doc()
  assert.ok(doc)
  assert.deepEqual(Object.keys(sent[0]).sort(), VIEW_KEYS)
  fail = false
  await m.retrySync()
  assert.equal(m.snapshot().syncStatus, 'saved')
  assert.equal(m.snapshot().syncError, '')
  assert.equal(m.snapshot().status, '')
  assert.equal(m.snapshot().page, 1)
  assert.equal(m.snapshot().visible, true)
  assert.equal(m.doc(), doc)
  assert.deepEqual(Object.keys(sent.at(-1)).sort(), VIEW_KEYS)
})

test('view syncs are serialized and obsolete queued views are skipped', async () => {
  let hold = true, release, reachedResolve
  const reached = new Promise(resolve => { reachedResolve = resolve })
  const sent = []
  const call = async (action, data) => {
    if (action === 'view') {
      sent.push(data)
      if (hold) { hold = false; reachedResolve(); await new Promise(resolve => { release = resolve }) }
    }
    return {ok: true}
  }
  const {m} = setup({call})
  const opening = m.open('a.pdf')
  await reached
  const second = m.locate(2)
  const third = m.locate(3)
  assert.deepEqual(sent.map(v => v.page), [1])
  release()
  await Promise.all([opening, second, third])
  assert.deepEqual(sent.map(v => v.page), [1, 3])
  assert.equal(m.snapshot().page, 3)
  assert.equal(m.snapshot().syncStatus, 'saved')
  assert.equal(sent.at(-1).viewRevision, m.snapshot().viewRevision)
})

test('a superseded in-flight sync failure does not become the current error', async () => {
  let rejectFirst, startedResolve
  const started = new Promise(resolve => { startedResolve = resolve })
  let first = true
  const sent = []
  const call = async (action, data) => {
    if (action === 'view') {
      sent.push(data)
      if (first) { first = false; startedResolve(); await new Promise((resolve, reject) => { rejectFirst = reject }) }
    }
    return {ok: true}
  }
  const {m} = setup({call})
  const opening = m.open('a.pdf')
  await started
  const moved = m.locate(2)
  rejectFirst(Error('offline'))
  await opening
  await moved
  assert.equal(m.snapshot().page, 2)
  assert.equal(m.snapshot().syncStatus, 'saved')
  assert.equal(m.snapshot().status, '')
  assert.equal(m.snapshot().syncError, '')
  assert.deepEqual(sent.map(v => v.page), [1, 2])
})

test('open loads page labels; outline resolves nested destinations and ignores missing targets', async () => {
  const doc = makeDoc(5, {labels: ['i', 'ii', '1', '2', '3']})
  const {m} = setup({load: async () => ({doc, version: 'v', path: 'a.pdf'})})
  await m.open('a.pdf')
  assert.deepEqual(m.snapshot().pageLabels, ['i', 'ii', '1', '2', '3'])
  const items = await m.outline()
  assert.deepEqual(items.map(x => [x.title, x.page, x.items[0].page]), [['Part', 1, 3]])
  assert.deepEqual(m.snapshot().outline, items)
  doc.getOutline = async () => [{title: 'group', dest: null, items: [{title: 'bad', dest: [99]}]}]
  const x = await m.outline()
  assert.equal(x[0].page, undefined)
  assert.equal(x[0].items[0].page, undefined)
})

test('open tolerates missing or failing page labels and a PDF without an outline', async () => {
  const doc = makeDoc(3)
  doc.getPageLabels = async () => { throw Error('labels unavailable') }
  delete doc.getOutline
  const {m} = setup({load: async () => ({doc, version: 'v', path: 'a.pdf'})})
  await m.open('a.pdf')
  assert.deepEqual(m.snapshot().pageLabels, [])
  assert.equal(m.snapshot().page, 1)
  assert.equal(m.snapshot().visible, true)
  assert.deepEqual(await m.outline(), [])
  assert.deepEqual(m.snapshot().outline, [])
})
