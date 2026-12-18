import {strict as assert} from 'node:assert'
import {test} from 'node:test'
import {createReaderModel,readOutline,readPageText} from './navigation.mjs'

function makeDoc(numPages=5,{labels=[],texts=[]}={}){
 function page(n){
  const value=texts[n-1]
  const items=value===undefined?[{str:'Page '+n+' text'}]:typeof value==='string'?value.split('').map(ch=>ch==='\n'?{str:'',hasEOL:true}:{str:ch}):value
  return {async getTextContent(){return {items}}}
 }
 return {
  numPages,destroyCount:0,
  async destroy(){this.destroyCount++},
  async getPage(n){if(!Number.isInteger(n)||n<1||n>numPages)throw Error('无效页码');return page(n)},
  async getPageLabels(){return labels},
  async getOutline(){return [{title:'Part',dest:[{ref:1}],items:[{title:'Sub',dest:'later',items:[]}]}]},
  async getDestination(name){return name==='later'?[{ref:2}]:null},
  async getPageIndex(ref){return ref.ref===1?0:ref.ref===2?2:-1},
 }
}

function setup({docs,call:caller,load:loader}={}){
 const calls=[]
 const call=caller?async(action,data)=>{calls.push({action,data});return caller(action,data)}:async(action,data)=>{calls.push({action,data});return {ok:true}}
 const load=loader||(async path=>{const value=docs?.[path];if(value instanceof Error)throw value;return {doc:value||makeDoc(5),version:path+'v',path}})
 const m=createReaderModel({call,load})
 return {m,calls}
}
const views=calls=>calls.filter(c=>c.action==='view').map(c=>c.data)
const VIEW_KEYS=['page','path','total','version','viewRevision','visible']

test('open: explicit page, same-path reopen keeps the current page, failures keep the old document',async()=>{
 const a=makeDoc(5),b=makeDoc(5),docs={'a.pdf':a,'b.pdf':b};let fail=false,shown=0
 const {m,calls}=setup({load:async path=>{if(fail&&path==='b.pdf')throw Error('offline');return {doc:docs[path],version:path+'v',path}}})
 await m.open('a.pdf',()=>shown++)
 assert.equal(m.snapshot().page,1);assert.equal(m.snapshot().visible,true);assert.equal(m.snapshot().total,5);assert.equal(m.snapshot().version,'a.pdfv');assert.equal(shown,1)
 const opened=await m.run({action:'open',path:'a.pdf',page:4},{},()=>shown++)
 assert.deepEqual(opened,{path:'a.pdf',page:4})
 assert.equal(m.snapshot().page,4);assert.equal(shown,2)
 await m.locate(2)
 await m.open('a.pdf',()=>shown++)
 assert.equal(m.snapshot().page,2)
 const before=m.doc()
 fail=true
 await assert.rejects(m.open('b.pdf'),/offline/)
 assert.equal(m.doc(),before);assert.equal(m.snapshot().path,'a.pdf');assert.equal(m.snapshot().page,2);assert.equal(m.snapshot().visible,true);assert.match(m.snapshot().status,/offline/)
 fail=false
 await assert.rejects(m.open('b.pdf',()=>{},99,{strictPage:true}),/有效文件页序/)
 assert.equal(m.doc(),before);assert.equal(m.snapshot().path,'a.pdf');assert.equal(m.snapshot().page,2)
 assert.ok(views(calls).length>=3)
 for(const view of views(calls))assert.deepEqual(Object.keys(view).sort(),VIEW_KEYS)
})

test('pages reads the page the user was on when speaking, resolves relative from it, and never moves the view',async()=>{
 const {m,calls}=setup()
 await m.open('a.pdf');await m.locate(2)
 const turn=m.snapshot()
 await m.locate(3)
 const revision=m.snapshot().viewRevision,syncs=views(calls).length
 const result=await m.run({action:'pages'},turn,()=>{},()=>true,'job-1')
 assert.deepEqual(result,{path:'a.pdf',page:2,text:'Page 2 text'})
 assert.deepEqual(Object.keys(result).sort(),['page','path','text'])
 assert.equal(m.snapshot().page,3);assert.equal(m.snapshot().viewRevision,revision);assert.equal(views(calls).length,syncs)
 assert.equal((await m.run({action:'pages',relative:1},turn)).page,3)
 assert.equal((await m.run({action:'pages',relative:-1},turn)).page,1)
 assert.equal((await m.run({action:'pages',page:4},turn)).page,4)
 assert.equal(m.snapshot().page,3)
 await assert.rejects(m.run({action:'pages',page:2,relative:1},turn),/不能同时/)
 await assert.rejects(m.run({action:'pages',relative:-5},turn),e=>{assert.match(e.message,/前面没有更多页/);assert.doesNotMatch(e.message,/5/);return true})
 await assert.rejects(m.run({action:'pages',relative:10},turn),e=>{assert.match(e.message,/后面没有更多页/);assert.doesNotMatch(e.message,/5/);return true})
 await assert.rejects(m.run({action:'pages',page:99},turn),e=>{assert.match(e.message,/这一页不存在/);assert.doesNotMatch(e.message,/5/);return true})
 assert.equal(m.snapshot().page,3)
})

test('pages extracts plain text only: EOL handling, 20000-char cap and an empty-layer error',async()=>{
 const doc=makeDoc(5,{texts:[[],[{str:'Hello'},{str:'world',hasEOL:true},{str:'next'}],[{str:'a'.repeat(20010)}]]})
 const {m}=setup({load:async()=>({doc,version:'v',path:'a.pdf'})})
 await m.open('a.pdf')
 assert.deepEqual(await m.run({action:'pages',page:2},m.snapshot()),{path:'a.pdf',page:2,text:'Hello world\nnext'})
 const long=await m.run({action:'pages',page:3},m.snapshot())
 assert.equal(long.truncated,true);assert.equal(long.text.length,20000);assert.equal(long.text,'a'.repeat(20000))
 assert.deepEqual(Object.keys(long).sort(),['page','path','text','truncated'])
 await assert.rejects(m.run({action:'pages',page:1},m.snapshot()),/只支持文字型 PDF/)
 await assert.rejects(readPageText(doc,1),/只支持文字型 PDF/)
})

test('navigate moves and syncs the view; out-of-range targets keep the page; stale jobs are rejected',async()=>{
 const {m,calls}=setup()
 await m.open('a.pdf')
 const moved=await m.run({action:'navigate',relative:1},m.snapshot())
 assert.deepEqual(moved,{path:'a.pdf',page:2})
 assert.equal(m.snapshot().page,2)
 assert.deepEqual(views(calls).at(-1),{path:'a.pdf',page:2,total:5,version:'a.pdfv',visible:true,viewRevision:m.snapshot().viewRevision})
 await assert.rejects(m.run({action:'navigate',relative:10},m.snapshot()),e=>{assert.match(e.message,/后面没有更多页/);assert.doesNotMatch(e.message,/5/);return true})
 assert.equal(m.snapshot().page,2)
 await assert.rejects(m.run({action:'navigate'},m.snapshot()),/请指定/)
 const beforeMove=m.snapshot()
 await m.locate(4)
 const at=m.snapshot().viewRevision
 await assert.rejects(m.run({action:'navigate',page:5},beforeMove,()=>{},()=>true,'job-2'),/阅读位置已变化/)
 await assert.rejects(m.run({action:'bookmark_open',id:'x'},beforeMove,()=>{},()=>true,'job-3'),/阅读位置已变化/)
 assert.equal(m.snapshot().page,4);assert.equal(m.snapshot().viewRevision,at)
 // pages stays allowed for the same file and answers from the turn snapshot page.
 const still=await m.run({action:'pages'},beforeMove,()=>{},()=>true,'job-4')
 assert.equal(still.page,2);assert.equal(m.snapshot().page,4)
})

test('close hides the view without destroying the document; reveal returns to the same page',async()=>{
 const {m}=setup()
 await m.open('a.pdf');await m.locate(3)
 const doc=m.doc(),turn=m.snapshot(),revision=m.snapshot().viewRevision
 await m.close()
 assert.equal(m.snapshot().visible,false);assert.equal(m.snapshot().page,3);assert.equal(m.doc(),doc);assert.equal(doc.destroyCount,0);assert.ok(m.snapshot().viewRevision>revision)
 await assert.rejects(m.run({action:'pages'},turn,()=>{},()=>true,'job-5'),/请先打开 PDF/)
 await m.reveal()
 assert.equal(m.snapshot().visible,true);assert.equal(m.snapshot().page,3);assert.equal(m.doc(),doc)
 const reopened=m.snapshot().viewRevision
 const result=await m.run({action:'close'})
 assert.deepEqual(result,{visible:false})
 assert.equal(m.snapshot().visible,false);assert.ok(m.snapshot().viewRevision>reopened)
 await m.reveal()
 assert.equal(m.snapshot().visible,true);assert.equal(m.snapshot().page,3);assert.equal(m.doc(),doc)
})

test('a newer open cancels and disposes the stale load without replacing the active view',async()=>{
 let release;const oldDoc=makeDoc(2),newDoc=makeDoc(2)
 const load=path=>path==='old.pdf'?new Promise(resolve=>{release=()=>resolve({doc:oldDoc,version:'1',path})}):Promise.resolve({doc:newDoc,version:'2',path})
 const {m}=setup({load})
 const pending=m.open('old.pdf');await new Promise(resolve=>setTimeout(resolve,0))
 await m.open('new.pdf');release()
 await assert.rejects(pending,/取消或目标已切换/)
 assert.equal(m.snapshot().path,'new.pdf');assert.equal(m.doc(),newDoc);assert.equal(oldDoc.destroyCount,1)
})

test('bookmarks: add uses the turn page and refreshes the list; open can jump to another file',async()=>{
 const docs={'a.pdf':makeDoc(5),'b.pdf':makeDoc(5)},requests=[]
 const call=async(action,data)=>{
  requests.push({action,data})
  if(action!=='bookmark')return {ok:true}
  if(data.args.action==='bookmark_add')return {path:'a.pdf',bookmark:{id:'x',path:'a.pdf',page:data.view.page,title:'saved'}}
  if(data.args.action==='bookmark_list')return {path:data.args.path,bookmarks:[{id:'x',page:data.view.page,title:'saved'}]}
  if(data.args.action==='bookmark_open')return {path:'b.pdf',bookmark:{id:'y',path:'b.pdf',page:4,title:'other'}}
  return {path:data.args.path}
 }
 const {m}=setup({docs,call})
 await m.open('a.pdf');await m.locate(2)
 const turn=m.snapshot()
 await m.locate(3)
 const added=await m.run({action:'bookmark_add',title:'saved'},turn,()=>{},()=>true,'job-6')
 assert.equal(added.bookmark.page,2)
 const add=requests.find(r=>r.data?.args?.action==='bookmark_add')
 assert.equal(add.data.view.page,2);assert.equal(add.data.jobId,'job-6')
 assert.equal(requests.find(r=>r.data?.args?.action==='bookmark_list').data.view.page,2)
 assert.equal(m.snapshot().page,3);assert.equal(m.snapshot().bookmarks[0].page,2)
 let shown=0
 const opened=await m.run({action:'bookmark_open',id:'y'},m.snapshot(),()=>shown++)
 assert.equal(opened.bookmark.page,4)
 assert.equal(m.snapshot().path,'b.pdf');assert.equal(m.snapshot().page,4);assert.equal(m.snapshot().visible,true);assert.equal(shown,1)
})

test('sync sends only whitelisted view fields and retry recovers from a host failure',async()=>{
 let fail=true;const sent=[]
 const call=async(action,data)=>{if(action==='view'){sent.push(data);if(fail)throw Error('offline')}return {ok:true}}
 const {m}=setup({call})
 await assert.rejects(m.open('a.pdf'),/宿主视图同步失败/)
 assert.equal(m.snapshot().syncStatus,'error');assert.equal(m.snapshot().visible,true);assert.ok(m.doc())
 assert.deepEqual(Object.keys(sent[0]).sort(),VIEW_KEYS)
 fail=false
 await m.retrySync()
 assert.equal(m.snapshot().syncStatus,'saved');assert.equal(m.snapshot().status,'')
 assert.deepEqual(Object.keys(sent.at(-1)).sort(),VIEW_KEYS)
})

test('open loads page labels; outline resolves nested destinations and ignores missing targets',async()=>{
 const doc=makeDoc(5,{labels:['i','ii','1','2','3']})
 const {m}=setup({load:async()=>({doc,version:'v',path:'a.pdf'})})
 await m.open('a.pdf')
 assert.deepEqual(m.snapshot().pageLabels,['i','ii','1','2','3'])
 const items=await m.outline()
 assert.deepEqual(items.map(x=>[x.title,x.page,x.items[0].page]),[['Part',1,3]])
 assert.deepEqual(m.snapshot().outline,items)
 doc.getOutline=async()=>[{title:'group',dest:null,items:[{title:'bad',dest:[99]}]}]
 const x=await m.outline()
 assert.equal(x[0].page,undefined);assert.equal(x[0].items[0].page,undefined)
})
