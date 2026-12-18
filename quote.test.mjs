import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {EXCERPT_LIMIT, excerpt, fileName, pageRange, pagesQuote, selectionQuote} from './quote.mjs'

const path = 'papers/The Ferry and the Bridge.pdf'
const version = 'v1:abc'
const rects = [[10, 20, 110, 34], [10, 36, 90, 50]]

function locatorOf(text) {
  const line = text.split('\n').find(value => value.startsWith('{'))
  assert.ok(line, 'quote carries a locator JSON line')
  return JSON.parse(line)
}

test('text selection shows the excerpt inline and keeps locator data on its own line', () => {
  const selection = {page: 2, kind: 'text', rects, text: 'A bridge  makes\ntravel faster, but changes where people meet.'}
  const {text, summary} = selectionQuote({path, version, selection})
  assert.equal(summary.label, '')
  assert.equal(summary.body, 'A bridge makes travel faster, but changes where people meet.')
  assert.equal(summary.title, path)
  assert.equal(summary.detail, '第 2 页 · 文字选区')
  assert.ok(!summary.body.includes('阅读引用') && !summary.body.includes('第 2 页') && !summary.body.includes('{'))
  const lines = text.split('\n')
  assert.equal(lines[0], summary.body)
  assert.equal(lines[1], '—— 第 2 页 · The Ferry and the Bridge.pdf')
  assert.ok(!text.startsWith('阅读引用') && lines.every(line => !line.startsWith('阅读引用')))
  assert.deepEqual(locatorOf(text), {path, version, ...selection})
})

test('long excerpts are shortened for display while the locator keeps the full selection', () => {
  const long = '桥'.repeat(EXCERPT_LIMIT + 20)
  const selection = {page: 4, kind: 'text', rects: [[1, 2, 3, 4]], text: '  ' + long + '\n' + long + '  '}
  const {text, summary} = selectionQuote({path, version, selection})
  assert.equal(Array.from(summary.body).length, EXCERPT_LIMIT + 1)
  assert.equal(summary.body, '桥'.repeat(EXCERPT_LIMIT) + '…')
  assert.equal(locatorOf(text).text, selection.text)
  assert.deepEqual(locatorOf(text).rects, selection.rects)
  assert.equal(text.split('\n')[0], summary.body)
})

test('excerpt never splits a surrogate pair and collapses surrounding whitespace', () => {
  const value = '  ' + '😀'.repeat(EXCERPT_LIMIT + 5) + '  '
  const shown = excerpt(value)
  assert.equal(Array.from(shown).length, EXCERPT_LIMIT + 1)
  assert.ok(shown.endsWith('…'))
  assert.ok(!shown.includes('\uFFFD'))
  assert.equal(excerpt('  short \n text  '), 'short text')
})

test('area selection names the page region without pretending there is an excerpt', () => {
  const selection = {page: 2, kind: 'area', rects: [[100, 200, 300, 260]], text: ''}
  const {text, summary} = selectionQuote({path, version, selection})
  assert.equal(summary.label, '')
  assert.equal(summary.body, '第 2 页的框选区域')
  assert.equal(summary.detail, '第 2 页 · 区域选区')
  assert.ok(text.startsWith('第 2 页的框选区域\n—— The Ferry and the Bridge.pdf\n{'))
  assert.ok(text.endsWith('\n请用 reading_document region 按此区域取图。'))
  assert.deepEqual(locatorOf(text), {path, version, ...selection})
  assert.ok(!summary.body.includes('{') && !summary.body.includes('阅读引用'))
})

test('page quotes stay short and compress consecutive pages into a range', () => {
  const one = pagesQuote({path, version, pages: [3]})
  assert.equal(one.summary.label, '')
  assert.equal(one.summary.body, '《The Ferry and the Bridge.pdf》第 3 页')
  assert.equal(one.summary.title, path)
  assert.equal(one.summary.detail, '第 3 页 · 整页引用')
  assert.ok(one.text.startsWith('《The Ferry and the Bridge.pdf》第 3 页\n{'))
  assert.ok(one.text.endsWith('\n请以这些文件页序为准，使用 reading_document pages 获取原文后回答。'))
  assert.deepEqual(locatorOf(one.text), {path, version, pages: [3]})
  const range = pagesQuote({path, version, pages: [2, 3, 4]})
  assert.equal(range.summary.body, '《The Ferry and the Bridge.pdf》第 2–4 页')
  assert.deepEqual(locatorOf(range.text).pages, [2, 3, 4])
  assert.equal(pageRange([1, 2]), '1–2')
  assert.equal(pageRange([1, 3, 4]), '1、3–4')
  assert.ok(!range.text.includes('阅读引用'))
})

test('file names cover nested paths without hiding the full path from the hover title', () => {
  assert.equal(fileName(path), 'The Ferry and the Bridge.pdf')
  assert.equal(fileName('C:\\docs\\a.pdf'), 'a.pdf')
  const {summary} = pagesQuote({path: 'archive/2026/demo.pdf', version, pages: [1]})
  assert.equal(summary.title, 'archive/2026/demo.pdf')
  assert.equal(summary.body, '《demo.pdf》第 1 页')
})

test('both quote entry points use the shared formatter and drop the old prefix', async () => {
  const layer = await readFile(new URL('./page-layer.mjs', import.meta.url), 'utf8')
  const ui = await readFile(new URL('./ui.mjs', import.meta.url), 'utf8')
  assert.match(layer, /selectionQuote\(/)
  assert.match(ui, /pagesQuote\(/)
  assert.ok(!layer.includes('阅读引用') && !ui.includes('阅读引用'))
})
