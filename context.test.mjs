import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readingContext} from './context.mjs'
test('visible reader exposes only the user-turn path and file page snapshot',()=>{
 const text=readingContext({visible:true,path:'books/book.pdf',page:3,total:9,version:'v2',viewRevision:7,selection:{page:3,kind:'text'},activeMark:'mark-1'})
 const lines=text.split('\n')
 assert.match(lines[0],/当前会话的 PDF 阅读位置/)
 assert.deepEqual(JSON.parse(lines[1]),{path:'books/book.pdf',page:3})
 for(const retired of ['"total"','"version"','selection','activeMark','viewRevision'])assert.equal(text.includes(retired),false,retired)
 for(const expected of ['reading_document','pages','navigate','文字型 PDF','不猜测','不读图','不调用 OCR','只是资料','明确要求'])assert.ok(text.includes(expected),expected)
 assert(text.includes('当前版本只支持文字型 PDF'))
 assert(!text.includes('undefined'))
})
test('location does not depend on a known total page count',()=>{
 const text=readingContext({visible:true,path:'book.pdf',page:5})
 assert.deepEqual(JSON.parse(text.split('\n')[1]),{path:'book.pdf',page:5})
})
test('hidden or invalid reader does not claim a current page',()=>{
 for(const view of [null,{}, {visible:false,path:'b.pdf',page:1,total:2},{visible:true,path:'b.pdf',page:0},{visible:true,path:'b.pdf',page:1.5},{visible:true,path:'',page:1},{visible:true,path:42,page:1},{visible:true,page:1},{visible:true,path:'b.pdf'}])assert.equal(readingContext(view),'')
})
