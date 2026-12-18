import {createHash,randomUUID} from 'node:crypto'
import {readPDF} from './core.mjs'
import {annotatedCopy,palette} from './export.mjs'

const digest=value=>createHash('sha256').update(value).digest('hex')
const slash=p=>String(p).replaceAll(String.fromCharCode(92),'/')
export function relativeName(root,target){
 const base=slash(root.displayPath??root).replace(/[/]$/,'')+'/'
 const full=slash(target.displayPath??target)
 return full.startsWith(base)?full.slice(base.length):full
}
export function writePolicy(ctx,sid){
 const service=ctx.get?.('sandboxPolicy');if(!service)return
 const session=ctx.sessions.get(sid);if(!session)throw Error('会话不可用')
 return service.resolve({session})
}
const limit=8*1024*1024
async function stored(fs,file){
 try{
  const stat=await fs.stat(file);if(!stat)return {}
  const data=JSON.parse(new TextDecoder().decode(await fs.readBytes(file,undefined,limit)))
  if(data?.schemaVersion!==1||!stat.version)throw Error('阅读记录版本不兼容，已保留原文件。')
  return {data,version:stat.version}
 }catch(e){if(e.code==='FS_NOT_FOUND')return {};throw e}
}
function validate(mark,total){
 if(!Number.isInteger(mark.page)||mark.page<1||mark.page>total||!['text','area'].includes(mark.kind)||!Object.hasOwn(palette,mark.color)||typeof mark.note!=='string'||mark.note.length>10000||typeof mark.text!=='string'||mark.text.length>50000||!Array.isArray(mark.rects)||!mark.rects.length||mark.rects.length>1000||mark.rects.some(r=>!Array.isArray(r)||r.length!==4||!r.every(x=>Number.isFinite(x)&&Math.abs(x)<1e7)||r[2]<=r[0]||r[3]<=r[1]))throw Error('请重新选择有效的页面范围。')
 if(mark.color==='none'&&!mark.note.trim())throw Error('请填写批注或选择高亮颜色。')
}
export function createLibrary(ctx){
 const fs=ctx.fs,locks=new Map(),known=new Map(),exports=new Map()
 async function serial(key,run){
  const promise=(locks.get(key)??Promise.resolve()).catch(()=>{}).then(run)
  locks.set(key,promise);try{return await promise}finally{if(locks.get(key)===promise)locks.delete(key)}
 }
 async function request(sid,scope,action,a,signal){
  const cwd=scope.workspaceRoot,root=await fs.resolve(cwd)
  async function resolve(path){const f=await fs.resolve(path,{cwd});if(!await fs.contains(root,f))throw Error('文件必须位于当前工作区。');return f}
  if(typeof a.path!=='string'||!a.path.toLowerCase().endsWith('.pdf'))throw Error('请选择 PDF。')
  if(slash(a.path).split('/').includes('..'))throw Error('路径超出阅读范围')
  const file=await resolve(a.path),path=relativeName(root,file),key=digest(String(file.targetKey??path))
  const main=await fs.stat(file)
  if(!main||main.type!=='file')throw Error('PDF 已移动或不存在。')
  let source
  if(action==='load'||action==='export'){
   source=await readPDF(ctx,sid,a.path)
   if(source.version!==main.version)throw Error('PDF 已变化，请重新打开。')
   known.set(key,{version:source.version,hash:digest(Buffer.from(source.data,'base64'))})
  }
  const info=known.get(key)
  if(info?.version!==main.version||!info||(action!=='load'&&a.version!==main.version))throw Error('PDF 已变化，请重新打开。')
  const docId=key.slice(0,24)+'-'+info.hash.slice(0,24)
  const side=async kind=>resolve('.dsh-reading-'+docId+'-'+kind+'.json')
  async function save(target,old,data){
   const text=JSON.stringify({schemaVersion:1,path,hash:info.hash,...data})
   if(Buffer.byteLength(text)>limit)throw Error('阅读记录超过容量，请保留草稿。')
   signal?.throwIfAborted()
   if((await fs.stat(file))?.version!==main.version)throw Error('PDF 已变化，未保存。')
   return fs.writeText(target,text,old.version?{kind:'replaceIfVersion',version:old.version}:{kind:'createIfAbsent'},signal,writePolicy(ctx,sid))
  }
  if(action==='load'){
   const result={...source,path,docId}
   // Detect previous records without opening unrelated PDFs or changing old metadata.
   if(fs.listDir)try{
    for(const entry of await fs.listDir(root,signal)){
     if(entry.type!=='file'||!entry.name.startsWith('.dsh-reading-')||!entry.name.endsWith('-notes.json'))continue
     const id=entry.name.slice(13,-11)
     if(!/^[a-f0-9]{24}-[a-f0-9]{24}$/.test(id)||id===docId)continue
     if(id.startsWith(key.slice(0,24)+'-'))result.warning='此路径有其他版本的批注，已保留，未自动套用。'
     if(id.endsWith('-'+info.hash.slice(0,24))){
      const prior=(await stored(fs,await resolve(entry.name))).data
      if(prior?.hash===info.hash&&prior.items?.length)(result.related??=[]).push({id,path:prior.path,count:prior.items.length})
     }
    }
   }catch{signal?.throwIfAborted()}
   try{
    result.progress=(await stored(fs,await side('progress'))).data
    const notes=(await stored(fs,await side('notes'))).data
    result.marks=notes?.items??[];result.revision=notes?.revision??0
    if(!Array.isArray(result.marks))throw Error('标记记录损坏')
    for(const mark of result.marks)validate(mark,Number.MAX_SAFE_INTEGER)
   }catch{result.marks=[];result.warning='阅读记录无法读取，已保留原文件，请检查后再编辑。'}
   return result
  }
  return serial(docId,async()=>{
   signal?.throwIfAborted()
   if(action==='progress'){
    const dest=await side('progress'),old=await stored(fs,dest)
    if(!Number.isSafeInteger(a.page)||a.page<1||!Number.isFinite(a.stamp))throw Error('无效阅读位置')
    if(old.data?.stamp>=a.stamp)return {superseded:true}
    await save(dest,old,{page:a.page,stamp:a.stamp,anchor:a.anchor});return {saved:true}
   }
   const dest=await side('notes'),old=await stored(fs,dest)
   const {items=[],revision=0,history=[]}=old.data??{}
   const snapshot={marks:items,revision}
   if(!Array.isArray(items)||!Number.isInteger(revision)||!Array.isArray(history))throw Error('批注数据损坏，请先检查原文件。')
   for(const item of items)validate(item,Number.MAX_SAFE_INTEGER)
   if(action==='annotations')return snapshot
   if(action==='import_marks'){
    if(items.length||a.revision!==revision||!(/^[a-f0-9]{24}-[a-f0-9]{24}$/.test(a.from))||!a.from.endsWith(info.hash.slice(0,24))||a.from===docId)throw Error('目标已有记录或原件不匹配。')
    const prior=(await stored(fs,await resolve('.dsh-reading-'+a.from+'-notes.json'))).data
    if(prior?.hash!==info.hash||!Array.isArray(prior.items))throw Error('找不到匹配的旧批注。')
    const next=prior.items.map(item=>{validate(item,a.total);return {...item,id:randomUUID(),rev:revision+1}})
    await save(dest,old,{items:next,revision:revision+1,history:[]})
    return {marks:next,revision:revision+1}
   }
   if(action==='export'||action==='export_status'){
    const token=docId+':'+a.requestId
    if(exports.has(token))return exports.get(token)
    if(action==='export_status')return {status:locks.has(docId)?'未完成或未知':'未知'}
    if(a.revision!==revision)throw Error('批注已更新，请刷新后再导出。')
    for(const mark of items)validate(mark,a.total)
    const out=await annotatedCopy(Buffer.from(source.data,'base64'),items,signal)
    for(let n=0;n<1000;n++){
     const output=path.slice(0,-4)+'-批注'+(n?'-'+n:'')+'.pdf',target=await resolve(output)
     try{if(await fs.stat(target))continue}catch(e){if(e.code!=='FS_NOT_FOUND')throw e}
     if((await fs.stat(file))?.version!==main.version||(await stored(fs,dest)).version!==old.version)throw Error('原件或批注已变化，未导出。')
     signal?.throwIfAborted()
     await fs.writeBytes(target,out,{kind:'createIfAbsent'},signal,writePolicy(ctx,sid))
     const receipt={output,requestId:a.requestId,status:'已写入，尚未校验',count:items.length,size:out.length}
     exports.set(token,receipt);if(exports.size>128)exports.delete(exports.keys().next().value)
     try{if(digest(await fs.readBytes(target,undefined,out.length))===digest(out))receipt.status='已导出'}catch{}
     return receipt
    }
    throw Error('没有可用的副本文件名。')
   }
   if(!a.requestId)throw Error('缺少操作编号')
   const prior=history.find(x=>x.requestId===a.requestId)
   if(prior)return {...snapshot,change:prior}
   const id=a.op==='add'?randomUUID():a.id
   const before=items.find(x=>x.id===id)??null
   if(a.op!=='add'&&a.op!=='undo'&&(!before||before.rev!==a.rev))throw Error('此批注已被修改或删除。请刷新核对，草稿仍保留。')
   const rev=revision+1
   let after
   if(a.op==='undo'){
    const original=history.find(x=>x.requestId===a.undoId&&x.id===id)
    const later=history.slice(history.indexOf(original)+1).filter(x=>x.id===id)
    if(!original||original.undone||later.some(x=>!x.undone&&!x.undoOf))throw Error('标记已变化，无法直接撤销。')
    original.undone=true;after=original.before&&{...original.before,rev}
   }else if(a.op==='add'){
    after={id,rev,page:a.page,kind:a.kind,rects:a.rects,text:a.text??'',color:a.color??'yellow',note:a.note??'',author:a.author,createdAt:Date.now()}
   }else if(a.op==='update')after={...before,rev,color:a.color??before.color,note:a.note??before.note}
   else if(a.op!=='remove')throw Error('未知标记操作')
   if(after)validate(after,a.total)
   const next=items.filter(x=>x.id!==id);if(after)next.push(after)
   next.sort((x,y)=>x.page-y.page||y.rects[0][3]-x.rects[0][3])
   const change={id,requestId:a.requestId,before,rev,undoOf:a.op==='undo'?a.undoId:undefined}
   await save(dest,old,{items:next,revision:rev,history:[...history.slice(-39),change]})
   return {marks:next,revision:rev,change}
  })
 }
 return request
}
