import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {layerCSS} from './page-layer.mjs'

// PDF.js TextLayer appends zero-size measurement canvases to document.body, outside the reader's
// own scroll container. Left in normal flow, their empty line boxes extend the whole document
// and let a wheel gesture over the PDF scroll the host UI itself.
test('PDF.js text measurement canvases stay out of document flow and are released', async () => {
  const pdfjs = await readFile(new URL('./node_modules/pdfjs-dist/build/pdf.mjs', import.meta.url), 'utf8')
  assert.match(pdfjs, /canvas\.className = "hiddenCanvasElement"/)
  assert.match(pdfjs, /document\.body\.append\(canvas\)/)
  assert.match(layerCSS, /canvas\.hiddenCanvasElement\{display:none!important\}/)
  const panels = await readFile(new URL('./page-layer.mjs', import.meta.url), 'utf8')
  assert.match(panels, /queueMicrotask\(\(\)=>\{try\{TextLayer\.cleanup\(\)\}catch\{\}\}\)/)
})
