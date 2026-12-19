// Browser-side reader model: one PDF, native text layer only.
// Nothing here renders canvases, reads images, searches or persists progress.
export async function readOutline(doc) {
 const walk=async items=>Promise.all((items??[]).map(async item=>{
  let page;
  try {const dest=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;if(dest?.length){const index=typeof dest[0]==='number'?dest[0]:await doc.getPageIndex(dest[0]);if(Number.isInteger(index)&&index>=0&&index<doc.numPages)page=index+1}}catch{}
  return {title:String(item.title??''),page,items:await walk(item.items)};
 }));
 return walk(await doc.getOutline?.());
}
export function validPage(page,total) {if(!Number.isInteger(page)||page<1||page>total)throw Error('请指定有效文件页序。');return page}
export const MAX_PAGE_TEXT=20000;
// Plain PDF.js text extraction only: no rendering, no images, no OCR fallback.
export async function readPageText(doc,page,limit=MAX_PAGE_TEXT) {
 const p=await doc.getPage(page),content=await p.getTextContent();
 let text=(content?.items??[]).map(x=>(x.str||'')+(x.hasEOL?'\n':' ')).join('');
 let truncated=false;
 if(text.length>limit){text=text.slice(0,limit);truncated=true}
 text=text.trim();
 if(!text)throw Error('当前版本只支持文字型 PDF，这一页没有可提取的文字。');
 return {text,truncated};
}

// The UI and the tool bridge share this per-session model. Async work owns an epoch.
export function createReaderModel({call,load}) {
 let s={path:'',page:1,total:0,version:'',visible:false,loading:false,status:'',zoom:1,fit:'width',viewRevision:0,outline:[],pageLabels:[],bookmarks:[],syncStatus:'idle',syncError:'',panel:null,locationNotice:'',focusId:0};
 let doc,epoch=0,position=0,syncRevision=0,syncTail=Promise.resolve(),lastSyncError='';
 const listeners=new Set();
 function set(patch){s={...s,...patch};listeners.forEach(f=>f())}
 const stale=()=>Error('阅读任务已取消或目标已切换，请重试。');
 const moved=()=>Error('阅读位置已变化，请重新核对。');
 const current=(id,guard)=>{if(id!==epoch||(guard&&!guard()))throw stale()};
 const dispose=async value=>{if(!value)return;try{await value.destroy?.()}catch{}};

 // Serialize host view writes. Obsolete queued views are skipped; the newest one still runs.
 // Only the whitelisted view shape leaves the browser.
 function sync(){
  const revision=++syncRevision;
  const view={path:s.path,page:s.page,total:s.total,version:s.version,visible:s.visible,viewRevision:s.viewRevision};
  set({syncStatus:'saving',syncError:''});
  const result=syncTail.then(async()=>{
   if(revision!==syncRevision)return {superseded:true};
   try{await call('view',view)}catch(e){
    if(revision!==syncRevision)return {superseded:true};
    const message='宿主视图同步失败（'+(e?.message||e)+'）';
    if(revision===syncRevision){lastSyncError=message;set({syncStatus:'error',syncError:message,status:message})}
    throw Error(message);
   }
   if(revision===syncRevision){
    const clear=!!lastSyncError&&s.status===lastSyncError;
    lastSyncError='';
    set({syncStatus:'saved',syncError:'',...(clear?{status:''}:{})});
   }
   return {saved:true};
  });
  syncTail=result.catch(()=>{});
  return result;
 }
 function cancelOpen(){epoch++;set({loading:false,status:''})}

 async function open(path,show=()=>{},page,options={}){
  const id=++epoch;
  set({loading:true,status:'打开中…',syncError:''});
  let loaded=null,committed=false;
  try{
   loaded=await load(path);
   current(id,options.isCurrent);
   const source=loaded?.doc;
   if(!source)throw Error('无法打开 PDF。');
   const total=source.numPages;
   let target;
   if(page!==undefined){
    if(options.strictPage)validPage(page,total);
    target=Number.isInteger(page)?Math.max(1,Math.min(page,total)):1;
   }else{
    const same=!!doc&&s.path===String(loaded.path||path);
    target=same?Math.max(1,Math.min(s.page,total)):1;
   }
   let labels=[];try{const value=await source.getPageLabels?.();if(Array.isArray(value))labels=value}catch{}
   current(id,options.isCurrent);
   const old=doc;doc=source;committed=true;position++;lastSyncError='';
   set({path:loaded.path||path,page:target,total,version:loaded.version??'',visible:true,loading:false,status:'',viewRevision:s.viewRevision+1,outline:[],pageLabels:labels,bookmarks:[],panel:options.panel??null,locationNotice:options.notice??(page!==undefined?'已定位到第 '+target+' 页':''),focusId:(s.focusId||0)+1});
   if(old&&old!==source)void dispose(old);
   try{show?.()}catch{}
   await sync();
   current(id,options.isCurrent);
   return s;
  }catch(e){
   if(!committed)await dispose(loaded?.doc);
   if(id===epoch)set({loading:false,status:e?.message||String(e)});
   throw e;
  }
 }

 async function locate(page,meta={}){
  if(!doc)throw Error('请先打开 PDF。');
  if(meta.path&&meta.path!==s.path)throw stale();
  validPage(page,s.total);
  position++;
  set({page,viewRevision:s.viewRevision+1,locationNotice:meta.notice||meta.title||'已定位到第 '+page+' 页',status:''});
  await sync();
  return s;
 }

 async function outline(){
  const id=epoch,source=doc;
  if(!source)throw Error('请先打开 PDF。');
  const items=await readOutline(source);
  current(id);
  set({outline:items});
  return items;
 }

 async function reveal(){
  if(!doc||s.visible)return;
  position++;
  set({visible:true,panel:null,viewRevision:s.viewRevision+1,status:'',loading:false,locationNotice:''});
  await sync();
 }

 // Closing hides the reader view but keeps the in-memory document for this session.
 async function close(){
  cancelOpen();
  position++;
  lastSyncError='';
  set({visible:false,panel:null,viewRevision:s.viewRevision+1,locationNotice:'',syncError:''});
  return sync();
 }

 async function run(a={},turn={},show=()=>{},isCurrent=()=>true,jobId){
  if(!isCurrent())throw stale();
  if(jobId&&turn.viewRevision!=null&&turn.viewRevision!==s.viewRevision&&!['pages','bookmark_add','bookmark_list'].includes(a.action))throw moved();
  if(a.action==='open'){
   await open(a.path,show,a.page,{isCurrent,strictPage:true});
   return {path:s.path,page:s.page};
  }
  if(a.action==='close'){
   await close();
   if(!isCurrent())throw stale();
   return {visible:false};
  }
  const began=epoch,at=position;
  const check=()=>current(began,isCurrent);

  if(a.action==='pages'){
   if(!s.visible||!doc)throw Error('请先打开 PDF。');
   if(a.path&&a.path!==s.path)throw stale();
   if(turn.path&&turn.path!==s.path)throw stale();
   if(turn.version&&s.version&&turn.version!==s.version)throw stale();
   if(a.page!==undefined&&a.relative!==undefined)throw Error('page 和 relative 不能同时指定。');
   const base=turn.path===s.path&&Number.isInteger(turn.page)&&turn.page>=1?turn.page:s.page;
   const relative=a.relative!==undefined;
   let target;
   if(a.page!==undefined){if(!Number.isInteger(a.page))throw Error('请指定有效的文件页序。');target=a.page}
   else if(relative){if(!Number.isInteger(a.relative))throw Error('relative 必须是整数。');target=base+a.relative}
   else target=base;
   if(!Number.isInteger(target))throw Error('请指定有效的文件页序。');
   if(target<1)throw Error(relative?'前面没有更多页了。':'这一页不存在。');
   if(target>s.total)throw Error(relative?'后面没有更多页了。':'这一页不存在。');
   check();
   const path=s.path,source=doc;
   const {text,truncated}=await readPageText(source,target);
   check();
   return truncated?{path,page:target,text,truncated:true}:{path,page:target,text};
  }

  if(a.action==='navigate'){
   if(!s.visible||!doc)throw Error('请先打开 PDF。');
   if(a.path&&a.path!==s.path)throw stale();
   if(turn.path&&turn.path!==s.path)throw stale();
   if(turn.version&&s.version&&turn.version!==s.version)throw stale();
   if(a.page===undefined&&a.relative===undefined)throw Error('请指定要前往的文件页序。');
   if(a.page!==undefined&&a.relative!==undefined)throw Error('page 和 relative 不能同时指定。');
   const base=turn.path===s.path&&Number.isInteger(turn.page)&&turn.page>=1?turn.page:s.page;
   const relative=a.relative!==undefined;
   let target;
   if(a.page!==undefined){if(!Number.isInteger(a.page))throw Error('请指定有效的文件页序。');target=a.page}
   else{if(!Number.isInteger(a.relative))throw Error('relative 必须是整数。');target=base+a.relative}
   if(!Number.isInteger(target))throw Error('请指定有效的文件页序。');
   if(target<1)throw Error(relative?'前面没有更多页了。':'这一页不存在。');
   if(target>s.total)throw Error(relative?'后面没有更多页了。':'这一页不存在。');
   check();
   await locate(target,{notice:'AI 已定位到第 '+target+' 页'});
   check();
   if(position!==at+1)throw stale();
   return {path:s.path,page:s.page};
  }

  if(['bookmark_add','bookmark_list','bookmark_open','bookmark_remove','bookmark_update'].includes(a.action)){
   const target=turn.path?turn:s;
   const result=await call('bookmark',{args:a,view:target,jobId});
   check();
   if(['bookmark_add','bookmark_update','bookmark_remove'].includes(a.action)){
    try{
     const list=await call('bookmark',{args:{action:'bookmark_list',path:result?.path||target.path},view:target});
     check();
     if(s.path===(result?.path||target.path))set({bookmarks:Array.isArray(list?.bookmarks)?list.bookmarks:[]});
    }catch(e){
     if(began!==epoch||!isCurrent())throw stale();
     if(s.visible)set({status:'书签已保存，列表刷新失败，请重新打开书签面板。'});
    }
   }
   if(a.action==='bookmark_open'&&result?.bookmark){
    if(at!==position)throw stale();
    check();
    const bookmark=result.bookmark,notice='已定位到书签 '+(bookmark.title||'');
    if(result.path===s.path){
     await locate(bookmark.page,{notice});
     check();
     if(position!==at+1)throw stale();
    }else{
     await open(result.path,show,bookmark.page,{isCurrent,strictPage:true,notice});
     if(position!==at+1)throw stale();
    }
   }
   return result;
  }
  throw Error('未知的阅读操作。');
 }

 const m={set,call,open,run,outline,locate,reveal,close,cancelOpen,sync,retrySync:()=>sync(),snapshot:()=>s,subscribe:f=>{listeners.add(f);return()=>listeners.delete(f)},doc:()=>doc,page:page=>locate(page)};
 return m;
}
