export const colors={yellow:['黄色','#ffd328'],green:['绿色','#49dc78'],blue:['蓝色','#47adff'],pink:['粉色','#ff75a5'],none:['仅批注','transparent']}
export const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),v=>v.toString(16)).join('-')
export function markActions(m){
 const undo=[],receipts=new Map()
 let exportController
 async function handle(a,turn,guard,jobId){
  const s=m.snapshot(),action=a.action,requestId=a.requestId||jobId||uid()
  if(!s.total||!s.visible||turn.path&&turn.path!==s.path||turn.version&&turn.version!==s.version||a.path&&a.path!==s.path)throw Error('请先打开并核对目标 PDF')
  const base={path:s.path,version:s.version,total:s.total,jobId,requestId}
  function check(){guard();const now=m.snapshot();if(s.docId!==now.docId||s.page!==now.page||s.viewRevision!==now.viewRevision||!now.visible)throw Error('阅读位置已变化，请重新核对。')}
  const refresh=async()=>{const data=await m.call('annotations',base);check();m.set(data);return data.marks}
  if(action==='annotation_list'){
   const marks=await refresh(),filter=(a.query||'').toLowerCase()
   return {path:s.path,related:s.related,marks:marks.filter(x=>(x.text+' '+x.note).toLowerCase().includes(filter)&&(!a.color||a.color===x.color))}
  }
  if(action==='annotation_import'){
   const result=await m.call('import_marks',{...base,from:a.id,revision:s.revision});check()
   m.set({...result,status:'已复制旧批注'});return {count:result.marks.length}
  }
  if(action==='annotation_open'){
   const mark=(await refresh()).find(x=>x.id===a.id);if(!mark)throw Error('找不到指定的批注')
   await m.locate(mark.page,{notice:'已定位到批注',focusMark:mark});if(m.snapshot().activeMark===mark)m.set({panel:'marks'});return {path:s.path,mark}
  }
  if(action==='export_status'){
   const result=receipts.get(requestId)||await m.call('export_status',base);check()
   m.set({receipt:result.output?result:null,status:result.status});return result
  }
  if(action==='export'){
   if(s.draft)throw Error('请先保存或取消正在编辑的批注。')
   if(exportController)throw Error('正在导出，请稍候')
   exportController=new AbortController();m.set({exporting:true,exportRequest:null,status:'正在导出…',receipt:null})
   try{
    const result=await m.call('export',{...base,revision:s.revision},exportController.signal)
    receipts.set(requestId,result);check();m.set({receipt:result,status:result.status+' · '+result.output+(result.size>64*1024*1024?' · 超过阅读器 64 MiB 限制':'')});return result
   }catch(e){if(m.snapshot().docId===s.docId)m.set({status:'请核对工作区副本',exportRequest:requestId});throw e}
   finally{exportController=null;m.set({exporting:false})}
  }
  const selection=async()=>{
   if(a.page&&a.page!==s.page)throw Error('请先展示目标页再标记。')
   if(a.query){
    for(let i=0;i<50&&!m.textSelector;i++){await new Promise(r=>setTimeout(r,60));check()}
    if(!m.textSelector)throw Error('等待页面渲染，稍后重试。')
    return m.textSelector(a.query)
   }
   if(a.rects){
    const p=await m.doc().getPage(s.page);check();const [x,y,r,t]=p.view
    if(a.rects.length!==1||a.rects.some(v=>v.length!==4||!v.every(Number.isFinite)||v[0]<x||v[1]<y||v[2]>r||v[3]>t||v[2]<=v[0]||v[3]<=v[1]))throw Error('请在页面内框选一个有效区域')
    return {kind:'area',page:s.page,rects:a.rects,text:''}
   }
   if(!s.selection||s.selection.page!==s.page)throw Error('请指定原文或先选择一个区域。')
   return s.selection
  }
  if(action==='select'){const chosen=await selection();check();await m.select(chosen);return {path:s.path,selection:chosen}}
  if(action==='region'){
   const chosen=await selection();check()
   const {images}=await m.crop(chosen);check();return {path:s.path,page:s.page,images}
  }
  if(jobId&&s.draft)throw Error('用户正在编辑批注，请先保存或取消。')
  const change=undo.findLast(x=>x.docId===s.docId)
  let edit
  if(action==='undo'){
   if(!change)throw Error('没有可以撤销的标记')
   edit={op:'undo',id:change.id,undoId:change.requestId}
  }else if(action==='annotation_add'){
   const chosen=s.draft&&!s.draft.id?s.draft:await selection();check()
   edit={kind:chosen.kind,rects:chosen.rects,text:chosen.text,page:chosen.page,op:'add',color:a.color??'yellow',note:a.note,author:jobId?'assistant':'user'}
  }else if(['annotation_update','annotation_remove'].includes(action)){
   edit={op:action.slice(11),id:a.id,rev:a.rev,color:a.color,note:a.note}
  }else throw Error('不支持的标记操作')
  check()
  let result
  try{result=await m.call('mark',{...base,...edit})}catch(error){
   if(!jobId&&/连接失败|Failed to fetch|NetworkError/.test(error.message))result=await m.call('mark',{...base,...edit})
   else throw error
  }
  if(action==='undo')undo.splice(undo.indexOf(change),1)
  else {undo.push({...result.change,docId:s.docId});if(undo.length>40)undo.shift()}
  if(m.snapshot().docId===s.docId&&m.snapshot().revision<=result.revision){
   m.set({marks:result.marks,revision:result.revision,canUndo:undo.some(x=>x.docId===s.docId)})
   if(m.snapshot().selection===s.selection&&m.snapshot().draft===s.draft&&m.snapshot().viewRevision===s.viewRevision){m.set({draft:null,activeMark:null,status:action==='undo'?'已撤销':'标记已保存'});await m.select(null)}
  }
  return {id:result.change.id,revision:result.revision,mark:result.marks.find(x=>x.id===result.change.id),saved:true}
 }
 return {handle,cancelExport:()=>exportController?.abort(),hasUndo:id=>undo.some(x=>x.docId===id)}
}
