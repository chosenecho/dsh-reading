import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PDFDocument,PDFName,degrees} from 'pdf-lib'
import {createLibrary} from './library.mjs'
import {annotatedCopy} from './export.mjs'
import {createReaderModel} from './navigation.mjs'
import {findPages} from './search.mjs'

const sample=await readFile(new URL('reading-demo.pdf',import.meta.url))
const selection={page:2,kind:'text',text:'A bridge',rects:[[40,650,140,670],[40,634,95,648]]}
const scope={workspaceRoot:'/books'}
function fixture(){
 const files=new Map(),versions=new Map(),local=new Map();let serial=0,deny=false
 const put=(path,value)=>{files.set(path,Buffer.from(value));versions.set(path,String(++serial))}
 for(const path of ['a.pdf','b.pdf','sub/a.pdf'])put('/books/'+path,sample)
 const write=async({targetKey:k},data,condition)=>{
  if(deny)throw Error('read only')
  if(condition.kind==='createIfAbsent')assert(!files.has(k),'must not overwrite')
  else assert.equal(condition.version,versions.get(k))
  put(k,data);return {version:versions.get(k)}
 }
 const fs={
  resolve(p){const path=p.startsWith('/')?p:'/books/'+p;return {displayPath:path,targetKey:path}},
  stat({targetKey:k}){return files.has(k)?{version:versions.get(k),size:files.get(k).length,type:'file'}:undefined},
  contains:(root,f)=>f.targetKey.startsWith(root.targetKey+'/'),
  readBytes:({targetKey:k})=>files.get(k),writeBytes:write,writeText:write,
  listDir(){return [...files.keys()].map(k=>({name:k.slice(7),type:'file'}))}
 }
 const request=createLibrary({fs,workspaceFiles:{scopeOf:()=>scope}})
 const call=(action,args={},signal)=>action==='view'?Promise.resolve({}):request('s',scope,action,{total:3,path:'a.pdf',version:'1',...args},signal)
 const model=(key='a')=>createReaderModel({call,storage:{setItem:(k,v)=>local.set(k,v),getItem:k=>local.get(k)},key,
  load:async path=>({...await call('load',{path}),doc:{numPages:3,destroy:async()=>{},getPageLabels:async()=>[]}}),findPages})
 return {files,put,call,model,deny:()=>{deny=true},allow:()=>{deny=false}}
}
test('progress is per file, shared across sessions, and older updates cannot win',async()=>{
 const {model,call}=fixture(),a=model(),b=model('b');await a.open('a.pdf');await a.locate(3);await b.open('/books/a.pdf');assert.equal(b.snapshot().page,3)
 await b.locate(2);assert.equal(a.snapshot().page,3);await a.close();await call('progress',{stamp:1,page:1});await a.open('sub/a.pdf');assert.equal(a.snapshot().page,1)
 await a.open('a.pdf');assert.equal(a.snapshot().page,2);await a.close();const after=model();await after.restore();assert.equal(after.snapshot().visible,false)
})
test('draft survives close, failed save and retry, edit conflict preserves newer notes',async()=>{
 const {model,deny,allow}=fixture();const a=model();await a.open('a.pdf');await a.select(selection);a.set({draft:{...selection,note:'草稿'}});await a.close()
 const b=model();await b.open('a.pdf');assert.equal(b.snapshot().draft.note,'草稿');deny();await assert.rejects(b.run({action:'annotation_add',note:'草稿'}),/read only/);assert(b.snapshot().draft);allow()
 const added=await b.run({action:'annotation_add',note:'草稿'});const c=model('second');await c.open('a.pdf');assert.equal(c.snapshot().marks[0].id,added.id)
 await b.run({action:'annotation_update',id:added.id,rev:1,note:'手改'});await assert.rejects(c.run({action:'annotation_remove',id:added.id,rev:1}),/修改/)
 await b.run({action:'annotation_update',id:added.id,rev:2,note:'再次修改'});await b.run({action:'undo'});assert.equal(b.snapshot().marks[0].note,'手改');await b.run({action:'undo'});assert.equal(b.snapshot().marks[0].note,'草稿')
})
test('duplicate files remain separate, matching old records are imported only by explicit choice',async()=>{
 const {call,put}=fixture();await call('load');const a={...selection,op:'add',note:'渡口',requestId:'add'}
 const saved=await call('mark',a);assert.equal((await call('mark',a)).revision,1)
 const b=await call('load',{path:'b.pdf'});assert.equal(b.marks.length,0);assert.equal(b.related[0].path,'a.pdf')
 const copy=await call('import_marks',{from:b.related[0].id,revision:0,path:'b.pdf',version:b.version});assert.equal(copy.marks.length,1);assert.notEqual(copy.marks[0].id,saved.marks[0].id)
 put('/books/a.pdf',Buffer.concat([sample,Buffer.from(' ')]));await assert.rejects(call('mark',a),/变化/);const changed=await call('load');assert.equal(changed.marks.length,0);assert.match(changed.warning,/其他版本/)
})
test('export preserves original and existing files, retries and cancellation are safe',async()=>{
 const {files,put,call}=fixture();await call('load');await call('mark',{...selection,op:'add',note:'渡口',requestId:'1'})
 const options={requestId:'out',revision:1};put('/books/a-批注.pdf','original');await assert.rejects(call('export',options,AbortSignal.abort()))
 const result=await call('export',options);assert.equal(result.output,'a-批注-1.pdf');assert.equal(result.status,'已导出');assert.deepEqual(await call('export',options),result)
 assert.deepEqual(files.get('/books/a.pdf'),sample);assert.equal(files.get('/books/a-批注.pdf').toString(),'original');assert(!files.has('/books/a-批注-2.pdf'))
 const out=await PDFDocument.load(files.get('/books/'+result.output));const annot=out.getPage(1).node.Annots().lookup(0)
 assert.equal(annot.get(PDFName.of('Contents')).decodeText(),'渡口');assert.equal(annot.get(PDFName.of('QuadPoints')).size(),16)
})
test('rotated crop box and previous annotations survive a second export',async()=>{
 const d=await PDFDocument.load(sample);d.getPage(1).setRotation(degrees(90));d.getPage(1).setCropBox(10,20,510,720)
 const bytes=await annotatedCopy(await d.save(),[{...selection,color:'yellow',id:'a'}])
 const out=await PDFDocument.load(await annotatedCopy(bytes,[{...selection,id:'b',kind:'area',color:'green',note:'扫描区'}]))
 const page=out.getPage(1);assert.equal(page.getRotation().angle,90);assert.deepEqual(page.getCropBox(),{x:10,y:20,width:510,height:720});assert.equal(page.node.Annots().size(),2)
})
test('stop and resume covers the tail, blank and failed pages stay distinct',async()=>{
 let stop=false;const doc={numPages:365,getPage:async n=>{if(n===10)throw Error('missing');return {getTextContent:async()=>({items:[{str:n===365?'最后一页':n===30?'':'正文'}]})}}}
 const partial=await findPages(doc,'最后一页',{stopped:()=>stop,progress:()=>{stop=true}});assert(!partial.finished)
 const all=await findPages(doc,'最后一页',{prior:partial});assert.equal(all.searchedPages,365);assert.equal(all.candidates[0].page,365);assert.deepEqual(all.empty,[30]);assert.deepEqual(all.failed,[10]);assert(!all.complete)
})
