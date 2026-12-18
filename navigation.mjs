import {markActions,uid} from './marks.mjs'
import {pagesFor} from './core.mjs';

export async function readOutline(doc) {
 const walk=async items=>Promise.all((items??[]).map(async item=>{
  let page;
  try {const dest=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;if(dest?.length){const index=typeof dest[0]==='number'?dest[0]:await doc.getPageIndex(dest[0]);if(Number.isInteger(index)&&index>=0&&index<doc.numPages)page=index+1}}catch{}
  return {title:String(item.title??''),page,items:await walk(item.items)};
 }));
 return walk(await doc.getOutline());
}
export function validPage(page,total) {if(!Number.isInteger(page)||page<1||page>total)throw Error('请指定有效文件页序。');return page}

// The UI and tool bridge share this per-session model. Async work owns a token.
export function createReaderModel({call,load,findPages,storage,key,readPages}) {
 let s={path:'',page:1,total:0,zoom:1,fit:'width',visible:false,status:'',loading:false,marks:[],viewRevision:0,searching:false,syncStatus:'idle',outline:[],pageLabels:[],returnLocation:null,locationNotice:''};
 let doc,epoch=0,position=0,searchEpoch=0,syncRevision=0,syncTail=Promise.resolve(),restoreStarted=false;
 const listeners=new Set()
 const draftKey=id=>key+':draft:'+id
 function set(value){
  if('draft' in value&&s.docId){
   try{storage.setItem(draftKey(s.docId),JSON.stringify(value.draft));value.draftUnsaved=false}
   catch{value.draftUnsaved=!!value.draft;value.status='无法暂存批注，请在关闭前保存。'}
  }
  s={...s,...value};listeners.forEach(f=>f())
 }
 const stale=()=>Error('阅读任务已取消或目标已切换，请重试。');
 const current=(id,guard=()=>true)=>{if(id!==epoch||!guard())throw stale()};
 const dispose=async value=>{try{await value?.destroy()}catch{}};
 let lastProgress,task
 function sync(saveProgress=false){
  if(saveProgress&&s.docId)lastProgress={path:s.path,version:s.version,page:s.page,anchor:s.anchor,stamp:performance.timeOrigin+performance.now()}
  const progress=lastProgress

  const revision=++syncRevision,view={path:s.path,page:s.page,total:s.total,version:s.version,visible:s.visible,viewRevision:s.viewRevision,selection:s.selection?{page:s.page,kind:s.selection.kind}:null,activeMark:s.activeMark?.id};
  set({syncStatus:'saving',syncError:''});
  const result=syncTail.then(async()=>{
   // Skip queued obsolete views. An in-flight write finishes before the latest one.
   if(revision!==syncRevision)return {superseded:true};
   const errors=[];
   try{await call('view',view)}catch(e){errors.push('宿主视图同步失败（'+e.message+'）')}
   if(progress)try{await call('progress',progress);if(progress===lastProgress)lastProgress=null}catch(e){errors.push('共享进度保存失败（'+e.message+'）')}
   try{storage.setItem(key,JSON.stringify({path:view.path,page:view.page,closed:!view.visible,version:view.version}))}catch(e){errors.push('本地阅读位置保存失败（'+e.message+'）')}
   if(errors.length){const error=Error(errors.join('；'));if(revision===syncRevision)set({syncStatus:'error',syncError:error.message});throw error}
   if(revision===syncRevision)set({syncStatus:'saved',syncError:''});
   return {saved:true};
  });
  syncTail=result.catch(()=>{});return result;
 }
 function cancelOpen(){epoch++;searchEpoch++;set({loading:false,searching:false,status:''})}
 async function open(path,show=()=>{},page,options={}){
  if(s.draft&&s.visible)throw Error('请先保存或取消正在编辑的批注。')
  const requested=page!==undefined
  const id=++epoch;searchEpoch++;position++;set({loading:true,searching:false,status:'打开中…'});let loaded,committed=false;
  try{
   loaded=await load(path);current(id,options.isCurrent);
   if(options.version&&loaded.version!==options.version)throw Error('PDF 版本已变化，请重新打开。');
   page??=loaded.progress?.page??(options.previous?.version===loaded.version?options.previous.page:1)??1
   if(options.strictPage)validPage(page,loaded.doc.numPages);
   let labels=[];try{labels=await loaded.doc.getPageLabels()??[]}catch{}
   current(id,options.isCurrent);
   const target=Math.max(1,Math.min(Number.isInteger(page)?page:1,loaded.doc.numPages)),old=doc;
   const origin=s.path?{path:s.path,page:s.page,...(s.anchor?{anchor:s.anchor}:{})}:null;doc=loaded.doc;committed=true;
   path=loaded.path||path;task=null;m.textSelector=null;lastProgress=null
   let draft=null
   if(loaded.docId)try{draft=JSON.parse(storage.getItem(draftKey(loaded.docId))||'null')}catch{}
   set({docId:loaded.docId})
   set({draft,selection:draft&&!draft.id&&draft.page===target?draft:null,focusQuery:null,activeMark:null,viewRevision:s.viewRevision+1,anchor:options.anchor??(!requested?loaded.progress?.anchor:null),docId:loaded.docId,related:loaded.related??[],marks:loaded.marks??[],revision:loaded.revision??0,canUndo:actions.hasUndo(loaded.docId),receipt:null,exportRequest:null,panel:draft?'marks':null,boxMode:false})
   set({path,page:target,total:doc.numPages,version:loaded.version,visible:true,loading:false,status:loaded.warning||'',bookmarks:[],outline:[],pageLabels:labels,search:null,returnLocation:options.returnLocation??null,locationNotice:options.notice??''});
   if(options.remember&&origin)set({returnLocation:origin});
   void dispose(old);show();const shownPosition=position;await sync(requested&&!options.previous);current(id,options.isCurrent);if(position!==shownPosition)throw stale();return s;
  }catch(e){if(!committed)await dispose(loaded?.doc);if(id===epoch)set({loading:false,status:e.message});throw e}
 }
 async function locate(page,meta={}){
  if(!doc)throw Error('请先打开 PDF。');
  if(meta.path&&meta.path!==s.path)throw stale();
  validPage(page,s.total);if(s.loading)cancelOpen()
  if(s.draft)throw Error('请先保存或取消批注。')
  position++;searchEpoch++;const origin={path:s.path,page:s.page,...(s.anchor?{anchor:s.anchor}:{})};if(page!==s.page)m.textSelector=null
  set({page,viewRevision:s.viewRevision+1,anchor:meta.anchor,selection:null,activeMark:meta.focusMark??null,focusQuery:meta.query,occurrence:meta.occurrence,focusId:position,searching:false,returnLocation:origin,locationNotice:meta.notice||meta.title||'已定位到第 '+page+' 页',status:''});
  await sync(true);return s;
 }
 async function outline(){const id=epoch,source=doc;if(!source)throw Error('请先打开 PDF。');const items=await readOutline(source);current(id);set({outline:items});return items}
 async function back(){const target=s.returnLocation;if(!target)return s;if(target.path!==s.path)return open(target.path,()=>{},target.page,{anchor:target.anchor,notice:'已返回原阅读位置'});await locate(target.page,{anchor:target.anchor,notice:'已返回原阅读位置'});set({returnLocation:null});return s}
 async function run(a,turn={},show=()=>{},isCurrent=()=>true,jobId){
  if(!isCurrent())throw stale();
  if(s.draft&&['open','navigate','back','annotation_open','bookmark_open'].includes(a.action)&&s.visible)throw Error('请先保存或取消批注。')
  if(jobId&&turn.viewRevision!=null&&turn.viewRevision!==s.viewRevision&&!['pages','outline','find','find_status','find_stop','find_resume','bookmark_add','bookmark_list'].includes(a.action))throw stale()
  if(a.action==='back'){if(!s.returnLocation)throw Error('没有可返回的位置');await back();return {path:s.path,page:s.page}}
  if(a.action==='zoom'){if(!Number.isFinite(a.scale)||a.scale<.5||a.scale>3)throw Error('缩放范围 0.5–3');set({zoom:a.scale});return {scale:a.scale}}
  if(a.action==='find_status'||a.action==='find_stop'){
   if(!task||a.taskId&&task.id!==a.taskId)throw stale()
   if(a.action==='find_stop')task.stopped=true
   return summary(task,a.offset)
  }
  if(a.action==='find_resume'){
   if(!task||a.taskId&&task.id!==a.taskId||s.searching)throw stale()
   a={...task.args,action:'find',resume:true,path:task.path}
  }
  if(a.action==='open'){
   await open(a.path,show,a.page,{isCurrent,version:a.version,strictPage:true,remember:!!s.path,notice:a.page?'已定位到第 '+a.page+' 页':''});return {success:true,path:s.path,version:s.version,total:s.total,page:s.page,visible:s.visible}
  }
  if(a.action==='close'){if(s.draftUnsaved)throw Error('批注未能暂存，请先保存。');await m.close();if(!isCurrent())throw stale();return {success:true,path:s.path,version:s.version,total:s.total,page:s.page,visible:s.visible}}
  const began=epoch,at=position;const check=()=>current(began,isCurrent);
  if(a.action.startsWith('annotation_')||['select','region','undo','export','export_status'].includes(a.action))return actions.handle(a,turn,check,jobId)
  if(a.action==='navigate'){if(a.path&&a.path!==s.path||!s.visible||turn.path&&turn.path!==s.path||turn.version&&turn.version!==s.version)throw stale();const hit=a.hitId&&task?.result?.candidates.find(x=>x.hitId===a.hitId)
   if(a.hitId&&(!hit||task.id!==a.taskId||task.path!==s.path||task.version!==s.version||hit.page!==a.page))throw stale()
   await locate(a.page,{occurrence:hit?.occurrence,query:hit?.term||a.query,notice:'AI 已定位到第 '+a.page+' 页'});check();if(at+1!==position)throw stale();return {page:s.page,path:s.path,version:s.version}}
  if(a.action.startsWith('bookmark_')){
   const target=turn.path?turn:s;
   const result=await call('bookmark',{args:a,view:target,jobId});check();
   if(['bookmark_add','bookmark_update','bookmark_remove'].includes(a.action)){
    try{const list=await call('bookmark',{args:{action:'bookmark_list',path:result.path},view:target});check();if(s.path===result.path)set({bookmarks:list.bookmarks})}catch(e){if(!isCurrent())throw e;set({status:'书签已保存，列表刷新失败，请重新打开书签面板。'})}
   }
   if(a.action==='bookmark_open'&&at!==position)throw stale();
   if(a.action==='bookmark_open'&&result.bookmark){
    if(at!==position)throw stale();
    if(result.path===s.path){await locate(result.bookmark.page,{notice:'已定位到书签 '+result.bookmark.title});check();if(at+1!==position)throw stale()}
    else await open(result.path,show,result.bookmark.page,{isCurrent,remember:true,notice:'已定位到书签 '+result.bookmark.title});
   }return result;
  }
  const path=a.path||turn.path||s.path;if(!path)throw Error('请先打开 PDF');
  let source=doc,temp=false,sourceVersion=s.version;
  if(!source||path!==s.path){const loaded=await load(path);source=loaded.doc;sourceVersion=loaded.version;temp=true;try{check();if(turn.path===path&&turn.version&&loaded.version!==turn.version)throw Error('文件版本已变化')}catch(e){await dispose(source);throw e}}
  else if(turn.path===path&&turn.version&&turn.version!==s.version)throw Error('文件版本已变化');
  try{
   if(a.version&&a.version!==sourceVersion)throw stale()
   if(a.action==='outline'){const items=await readOutline(source);check();if(!temp)set({outline:items});return {path,outline:items}}
   if(a.action==='find'){
    const searchId=++searchEpoch,center=turn.path===path?turn.page:path===s.path?s.page:1
    const last=source.numPages
    let range=[1,last]
    if(a.scope==='near')range=[Math.max(1,center-5),Math.min(last,center+5)]
    if(a.scope==='range')range=[a.start,a.end]
    if(a.scope==='chapter'){
     const starts=[];function collect(items){for(const x of items){if(x.page)starts.push(x.page);collect(x.items)}}
     collect(await readOutline(source));check();starts.sort((x,y)=>x-y)
     const from=starts.findLast(x=>x<=center);if(!from)throw Error('没有可用的目录边界，请指定页段。')
     range=[from,(starts.find(x=>x>center)??last+1)-1]
    }
    if(a.resume&&(!task||task.version!==sourceVersion))throw stale()
    const job=task=a.resume?task:{id:uid(),path,version:sourceVersion,args:a,center,range}
    job.stopped=false
    set({searching:true,status:'正在查找相关内容…'})
    const cancelled=()=>began!==epoch||searchId!==searchEpoch||!isCurrent()
    const progress=r=>{if(cancelled())return;job.result=r;if(path===s.path)set({search:{...r,taskId:job.id}})}
    try{
     do{
      const result=await findPages(source,a.query,{isCancelled:cancelled,stopped:()=>job.stopped,progress,prior:job.result,range:job.range,center:job.center})
      if(cancelled())throw stale();progress(result)
      if(jobId||job.stopped||result.finished!==false)break
     }while(true)

     return summary(job,0)
    }finally{if(searchId===searchEpoch)set({searching:false,status:''})}
   }
   const pages=pagesFor(a,turn.path===path?turn:temp?{page:1}:s,source.numPages);set({status:'正在读取第 '+pages.join('、')+' 页'});
   try{const result=await readPages(source,pages,()=>{check()});check();return {path,pages,...result}}finally{if(began===epoch)set({status:''})}
  }finally{if(temp)await dispose(source)}
 }
 function summary(job,offset=0){const r=job.result??{candidates:[]};return {...r,path:job.path,version:job.version,taskId:job.id,stopped:!!job.stopped,matches:r.candidates.length,candidates:r.candidates.slice(offset,offset+16)}}
 const m={set,call,open,run,outline,locate,back,cancelOpen,retrySync:()=>sync(),snapshot:()=>s,subscribe:f=>{listeners.add(f);return()=>listeners.delete(f)},doc:()=>doc,
  async reveal(){if(doc&&!s.visible){set({visible:true,panel:s.draft?'marks':null,viewRevision:s.viewRevision+1});await sync()}},
  async select(selection){if(s.draft)throw Error('请先保存或取消批注。');set({selection,boxMode:false,activeMark:null,viewRevision:s.viewRevision+1});await sync()},
  async scroll(anchor){set({anchor});await sync(true)},
  cancelExport:()=>actions.cancelExport(),
  async page(page){validPage(page,s.total);position++;searchEpoch++;set({page,searching:false,locationNotice:'',status:''});await sync();return s},
  close(){if(s.draftUnsaved)throw Error('请先保存批注。');actions.cancelExport();cancelOpen();set({visible:false,panel:null,selection:null,viewRevision:s.viewRevision+1});return sync()},
  async restore(show=()=>{},isCurrent=()=>true){if(doc||restoreStarted||s.loading)return;restoreStarted=true;try{const value=JSON.parse(storage.getItem(key));if(value?.path&&!value.closed&&isCurrent())await open(value.path,show,undefined,{isCurrent,previous:value})}catch(e){if(isCurrent())set({status:e.message})}},
 };const actions=markActions(m);return m;
}
