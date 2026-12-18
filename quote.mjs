// Composer quotes have two faces: `text` travels with the message (and to the
// model), while `summary` only replaces how an unsent quote is displayed.
// Keep the readable lines first and the exact locator data on its own line.

export const EXCERPT_LIMIT = 80

const oneLine = value => String(value ?? '').replace(/\s+/gu, ' ').trim()

/** Last path segment, accepting both POSIX and Windows separators. */
export function fileName(path) {
  const value = String(path ?? '')
  return value.split(/[\\/]/u).pop() || value
}

/** One-line display excerpt; the full selection stays in the locator. */
export function excerpt(text, limit = EXCERPT_LIMIT) {
  const chars = Array.from(oneLine(text))
  if (chars.length <= limit) return chars.join('')
  return chars.slice(0, Math.max(1, limit)).join('').trimEnd() + '…'
}

/** Consecutive pages become a range: [2,3,4] → "2–4", [1,3] → "1、3". */
export function pageRange(pages) {
  const sorted = [...new Set(pages)].sort((a, b) => a - b)
  const parts = []
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i]
    let end = start
    while (i + 1 < sorted.length && sorted[i + 1] === end + 1) end = sorted[++i]
    parts.push(end > start ? start + '–' + end : String(start))
  }
  return parts.join('、')
}

export function selectionQuote({path, version, selection}) {
  const page = selection.page
  const title = String(path ?? '')
  const name = fileName(title)
  if (selection.kind === 'area') {
    const body = '第 ' + page + ' 页的框选区域'
    return {
      text: [
        body,
        '—— ' + name,
        JSON.stringify({path, version, ...selection}),
        '请用 reading_document region 按此区域取图。',
      ].join('\n'),
      summary: {label: '', title, detail: '第 ' + page + ' 页 · 区域选区', body},
    }
  }
  const shown = excerpt(selection.text) || '第 ' + page + ' 页的文字选区'
  return {
    text: [
      shown,
      '—— 第 ' + page + ' 页 · ' + name,
      JSON.stringify({path, version, ...selection}),
    ].join('\n'),
    summary: {label: '', title, detail: '第 ' + page + ' 页 · 文字选区', body: shown},
  }
}

export function pagesQuote({path, version, pages}) {
  const title = String(path ?? '')
  const range = pageRange(pages)
  const body = '《' + fileName(title) + '》第 ' + range + ' 页'
  return {
    text: [
      body,
      JSON.stringify({path, version, pages}),
      '请以这些文件页序为准，使用 reading_document pages 获取原文后回答。',
    ].join('\n'),
    summary: {label: '', title, detail: '第 ' + range + ' 页 · 整页引用', body},
  }
}
