import assert from 'node:assert/strict'
import {test} from 'node:test'
import {listPDFs,pagesFor,readPDF} from './core.mjs'

test('workspace picker lists metadata, sorts by modification time and distinguishes duplicate names',async()=>{
 const root={targetKey:'/work'},visited=[]
 const dir=(name,targetKey='/work/'+name)=>({name,type:'directory',target:{targetKey}})
 const pdf=(name,key,props={})=>({name,type:'file',target:{targetKey:key},size:5,...props})
 const fs={
  resolve:async path=>({targetKey:path}),contains:(_,child)=>child.targetKey.startsWith('/work/')||child.targetKey===root.targetKey,
  async listDir(target){
   visited.push(target.targetKey)
   if(target.targetKey==='/work/locked')throw Error('unreadable')
   if(target.targetKey==='/work/books')return [dir('loop','/work'),pdf('a.PDF','/work/books/a.PDF',{version:'1:2:5:3000000:0'})]
   return [dir('books'),dir('locked'),dir('.git'),dir('node_modules'),dir('alias','/elsewhere'),
    pdf('a.PDF','/work/a.PDF',{mtimeMs:1}),pdf('outside.pdf','/elsewhere/a.pdf'),pdf('notes.txt','/work/notes.txt'),
    pdf('large.pdf','/work/large.pdf',{size:64*1024*1024+1})]
  }
 }
 const {files,skipped}=await listPDFs(fs,'/work','/work/books/a.PDF')
 assert.deepEqual(visited,['/work','/work/books','/work/locked'])
 assert.equal(skipped,1)
 assert.deepEqual(files.map(f=>f.path),['books/a.PDF','a.PDF','large.pdf'])
 assert.equal(files[0].modified,3)
 assert.deepEqual(files.map(f=>f.current),[true,false,false])
 assert.deepEqual(files.map(f=>f.tooLarge),[false,false,true])
})

test('listing reports root failures and honours cancellation',async()=>{
 const fs={resolve:async p=>p,listDir:async()=>{throw Error('unavailable')}}
 await assert.rejects(listPDFs(fs,'/work'),/unavailable/)
 await assert.rejects(listPDFs(fs,'/work','',AbortSignal.abort()),{name:'AbortError'})
})
test('turn current and previous',()=>{assert.deepEqual(pagesFor({}, {page:3},10),[3]);assert.deepEqual(pagesFor({relative:-1},{page:3},10),[2])})
test('ordered pages',()=>assert.deepEqual(pagesFor({pages:[3,2,3]},{page:1},5),[2,3]))
test('invalid pages',()=>{for(const pages of [[0],[6],[1.5],[],[1,2,3,4,5]])assert.throws(()=>pagesFor({pages},{page:1},5))})
test('invalid paths',async()=>{const ctx={workspaceFiles:{scopeOf:async()=>({workspaceRoot:'/work'})}};for(const path of ['../secret.pdf','a.txt'])await assert.rejects(readPDF(ctx,'s',path))})

test('explicit single page overrides current page and validates bounds',()=>{assert.deepEqual(pagesFor({page:3},{page:2},4),[3]);assert.deepEqual(pagesFor({page:2,pages:[1,3]},{page:4},4),[1,3]);assert.throws(()=>pagesFor({page:99},{page:2},4))})

test('missing file returns clear error',async()=>{const ctx={workspaceFiles:{scopeOf:async()=>({workspaceRoot:'/work'})},fs:{resolve:async p=>p,contains:()=>true,stat:async()=>undefined}};await assert.rejects(readPDF(ctx,'s','missing.pdf'),/找不到 PDF/)});
