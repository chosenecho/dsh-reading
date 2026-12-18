import * as pdfjs from 'pdfjs-dist';
import {createReaderModel} from './navigation.mjs';
import {createReaderUI} from './ui.mjs';
import {pollReader} from './delivery.mjs';
pdfjs.GlobalWorkerOptions.workerSrc='/ka-reading-worker';
window.__ModuleLoader__.load({id:'dsh-reading',factory(require){
const {createElement:h,useEffect,useSyncExternalStore}=require('react'),models=new Map();
function model(sid){
 if(models.has(sid))return models.get(sid);
 const call=async(action,data={},signal)=>{const r=await fetch('/ka-reading',{signal,method:'POST',headers:{'Content-Type':'application/json','X-KA-Reading':'1'},body:JSON.stringify({sessionId:sid,action,...data})});if(!r.ok)throw Error('阅读连接失败');const v=await r.json();if(v.error)throw Error(v.error);return v};
 const load=async path=>{const v=await call('load',{path});const doc=await pdfjs.getDocument({data:Uint8Array.from(atob(v.data),c=>c.charCodeAt(0)),isEvalSupported:false}).promise;return {doc,version:v.version,path:v.path}};
 const m=createReaderModel({call,load});models.set(sid,m);return m;
}
return {inject:['slots','sidebarRightTabs','sidebarRight'],apply(ctx){const key='dsh-reading',kind='reading',show=sid=>ctx.sidebarRight.openTabIn(sid,kind),slot=(name,attrs,body)=>ctx.effect(()=>ctx.slots.inject(name,()=>ctx.slots.register({name,...attrs},body)));
const icon=({size=22,className})=>h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round',className,'aria-hidden':true},h('path',{d:'M12 6c-2-2-5-2-9-1v14c4-1 7-1 9 1m0-14c2-2 5-2 9-1v14c-4-1-7-1-9 1m0-14v14'}));
ctx.effect(()=>ctx.sidebarRightTabs.register({id:key,kind,title:()=> '阅读',keepMounted:true,guide:[{id:'reading',order:41,title:()=> '阅读',description:()=> 'PDF 翻译与导读',icon}]}));ctx.effect(()=>ctx.sidebarRight.registerCloseHandler(kind,sid=>{void models.get(sid)?.close().catch(()=>{})}));
function Entry({sessionId}){useEffect(()=>{
 const m=model(sessionId);let stopped=false,timer;const active=()=>!stopped;
 const reveal=()=>{if(!stopped)show(sessionId)};
 async function poll(){try{await pollReader(m.call,active,async j=>{
  if(stopped)throw Error('会话已切换');
  let live=true
  const verify=setInterval(async()=>{try{if(!(await m.call('active',{jobId:j.id})).active)live=false}catch{live=false}},1000)
  let result
  try{result=await m.run(j.args,j.turn,reveal,()=>active()&&live&&Date.now()<j.deadline,j.id)}finally{clearInterval(verify)}
  if(stopped)throw Error('会话已切换');
  if(j.args.action==='close'){
   const tabs=ctx.sidebarRight.tabsIn(sessionId).filter(t=>t.kind===kind);
   for(const tab of tabs){if(stopped)throw Error('会话已切换');await ctx.sidebarRight.closeIn(sessionId,tab.id)}
   if(stopped)throw Error('会话已切换');
   if(ctx.sidebarRight.tabsIn(sessionId).some(t=>t.kind===kind))throw Error('阅读视图尚未关闭，请重试');
  }
  return result;
 })}catch{}finally{if(!stopped)timer=setTimeout(poll,650)}}
 void poll();return()=>{stopped=true;clearTimeout(timer);m.cancelOpen()};
},[sessionId]);return null}

const Body=createReaderUI(require('react'),model,show,pdfjs.TextLayer);
slot('conversation.session.header.actions',{id:key},Entry);slot('conversation.hero.options',{id:key},Entry);slot('sidebar.right.pane.tab',{key},Body);slot('sidebar.right.pane.tab.title',{key},({sessionId})=>{const m=model(sessionId),s=useSyncExternalStore(m.subscribe,m.snapshot);return h('span',null,s.path.split(/[\/]/).pop()||'阅读')});slot('sidebar.right.tab.document.actions',{id:key},({sessionId,absolutePath})=>/.pdf$/i.test(absolutePath)?h('button',{type:'button',title:'在阅读工作区打开 PDF','aria-label':'阅读 PDF',style:{font:'inherit',color:'inherit',background:'transparent',border:0,borderRadius:8,padding:'6px 10px',cursor:'pointer'},onClick:()=>void model(sessionId).open(absolutePath,()=>show(sessionId)).catch(e=>model(sessionId).set({status:e.message}))},'阅读'):null)
}}}})
