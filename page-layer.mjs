import {colors} from './marks.mjs'
import {normalized} from './search.mjs'
import {selectionQuote} from './quote.mjs'

const sorted=([a,b,c,d])=>[Math.min(a,c),Math.min(b,d),Math.max(a,c),Math.max(b,d)]
const bounds=(v,r)=>sorted(v.convertToViewportRectangle(r))
const style=([x,y,u,w])=>({left:x,top:y,width:u-x,height:w-y})
const pdfBox=(v,[x,y,u,w])=>sorted([...v.convertToPdfPoint(x,y),...v.convertToPdfPoint(u,w)])
// Join fragments of one selected line into a single band without bridging adjacent lines or columns.
export function mergeRects(rects,vertical=false){
 const bands=[]
 const ordered=rects.map(r=>[r[0],r[1],r[2],r[3]]).sort((a,b)=>vertical?a[1]-b[1]||a[0]-b[0]:a[0]-b[0]||a[1]-b[1])
 for(const r of ordered){
  let best=null,score=0
  for(const band of bands){
   const thickness=vertical?Math.min(r[2]-r[0],band[2]-band[0]):Math.min(r[3]-r[1],band[3]-band[1])
   const overlap=vertical?Math.min(r[2],band[2])-Math.max(r[0],band[0]):Math.min(r[3],band[3])-Math.max(r[1],band[1])
   const gap=vertical?r[1]-band[3]:r[0]-band[2]
   if(overlap>=thickness*.55&&gap<=Math.max(2,thickness*.38)&&overlap/thickness>score){best=band;score=overlap/thickness}
  }
  if(!best){bands.push(r);continue}
  best[0]=Math.min(best[0],r[0]);best[1]=Math.min(best[1],r[1]);best[2]=Math.max(best[2],r[2]);best[3]=Math.max(best[3],r[3])
 }
 return bands
}
function trimRange(range,node){
 const trimmed=range.cloneRange(),parts=[],walk=document.createTreeWalker(node,NodeFilter.SHOW_TEXT)
 for(let n=walk.nextNode();n;n=walk.nextNode()){
  if(!n.data||!trimmed.intersectsNode(n))continue
  let a=n===trimmed.startContainer?trimmed.startOffset:0,b=n===trimmed.endContainer?trimmed.endOffset:n.data.length
  if(a<b)parts.push({n,a,b})
 }
 let first=0,last=parts.length-1
 for(;first<=last;first++){const p=parts[first],text=p.n.data.slice(p.a,p.b),at=text.search(/\S/);if(at>=0){p.a+=at;break}}
 if(first>last)return null
 for(;last>=first;last--){const p=parts[last],text=p.n.data.slice(p.a,p.b),at=text.trimEnd().length;if(at>0){p.b=p.a+at;break}}
 trimmed.setStart(parts[first].n,parts[first].a);trimmed.setEnd(parts[last].n,parts[last].b)
 return trimmed
}
function rangeData(range,node,viewport,page){
 const origin=node.getBoundingClientRect()
 const trimmed=trimRange(range,node),text=trimmed?.toString().trim()
 if(!trimmed||!text)throw Error('无法可靠定位原句，请改用框选。')
 const boxes=Array.from(trimmed.getClientRects()).filter(r=>r.width>.2&&r.height>.2).map(r=>[r.left-origin.left,r.top-origin.top,r.right-origin.left,r.bottom-origin.top])
 const rects=mergeRects(boxes,viewport.rotation%180!==0).map(r=>pdfBox(viewport,r))
 if(!rects.length)throw Error('无法可靠定位原句，请改用框选。')
 return {kind:'text',text,rects,page}
}
function locateText(node,viewport,page,query,occurrence){
 const needle=normalized(query),map=[];let text=''
 for(const span of node.querySelectorAll('span')){
  const n=span.firstChild;if(n?.nodeType!==3)continue
  for(let i=0;i<n.length;i++){
   const c=normalized(n.data[i]);text+=c
   for(let j=0;j<c.length;j++)map.push([n,i])
  }
 }
 let at=text.indexOf(needle)
 for(let i=0;i<occurrence&&at>=0;i++)at=text.indexOf(needle,at+needle.length)
 if(!needle||at<0)throw Error('未精确匹配原文，请核对或框选。')
 if(occurrence==null&&text.indexOf(needle,at+1)>=0)throw Error('本页有多处匹配，请提供更长的原句。')
 const range=document.createRange(),[last,i]=map[at+needle.length-1]
 range.setStart(...map[at]);range.setEnd(last,i+1)
 return rangeData(range,node,viewport,page)
}
export async function cropPage(doc,selection){
 const p=await doc.getPage(selection.page),base=p.getViewport({scale:1})
 const rects=selection.rects.map(r=>bounds(base,r))
 const x=Math.max(0,Math.min(...rects.map(r=>r[0]))),y=Math.max(0,Math.min(...rects.map(r=>r[1])))
 const w=Math.min(base.width,Math.max(...rects.map(r=>r[2])))-x,h=Math.min(base.height,Math.max(...rects.map(r=>r[3])))-y
 if(w<=0||h<=0)throw Error('选区超出页面。')
 const scale=Math.min(3,1800/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.ceil(w*scale);c.height=Math.ceil(h*scale)
 const context=c.getContext('2d');context.beginPath();for(const [l,t,r,b] of rects)context.rect((l-x)*scale,(t-y)*scale,(r-l)*scale,(b-t)*scale);context.clip()
 await p.render({canvasContext:context,viewport:p.getViewport({scale,offsetX:-x*scale,offsetY:-y*scale})}).promise
 return c
}
export const layerCSS=`
canvas.hiddenCanvasElement{display:none!important}
.rd-text,.rd-overlay{position:absolute;inset:0;overflow:clip;line-height:1;transform-origin:0 0}
.rd-text{--min-font-size:1;--text-scale-factor:calc(var(--total-scale-factor)*var(--min-font-size));--min-font-size-inv:calc(1 / var(--min-font-size));user-select:text;text-align:left;text-size-adjust:none}
.rd-text :is(span,br){position:absolute;white-space:pre;color:transparent;cursor:text;transform-origin:0 0;font-size:calc(var(--text-scale-factor)*var(--font-height,0));transform:rotate(var(--rotate,0deg)) scaleX(var(--scale-x,1)) scale(var(--min-font-size-inv))}
.rd-text ::selection{background:#3b82f64d;color:transparent}
.rd-text[data-main-rotation='90']{transform:rotate(90deg) translateY(-100%)}.rd-text[data-main-rotation='180']{transform:rotate(180deg) translate(-100%,-100%)}.rd-text[data-main-rotation='270']{transform:rotate(270deg) translateX(-100%)}
.rd-overlay,.rd-hit{pointer-events:none}.rd-overlay.rd-boxing{touch-action:none;pointer-events:auto;cursor:crosshair;user-select:none}
.rd-overlay i{position:absolute;display:block;opacity:.38;mix-blend-mode:multiply}.rd-overlay i.rd-selection{opacity:1;border-radius:3px;background:#3b82f64d}.rd-overlay i.rd-active{opacity:.72;border-radius:3px;outline:2px solid #1268de;outline-offset:1px}.rd-overlay i.rd-preview{opacity:1;mix-blend-mode:normal;border-radius:3px;background:#3b82f61f;outline:2px solid #1268de;outline-offset:-1px}
.rd .rd-pin{position:absolute;pointer-events:auto;min-width:18px;min-height:18px;height:18px;padding:0 2px;color:#171718!important;background:#fff4ac!important;border:1px solid #765a17!important;font-size:12px!important}
.rd .rd-float{position:absolute;z-index:2;display:flex;align-items:center;gap:2px;flex-wrap:wrap;padding:5px;max-width:100%;border:1px solid var(--line);background:var(--bg);box-shadow:var(--shadow);border-radius:12px}
.rd .rd-swatch{padding:3px;min-width:26px;min-height:28px}.rd-swatch i{width:16px;height:16px;border-radius:50%;border:1px solid #8885}.rd-swatch[aria-pressed=true] i{outline:1px solid currentColor;outline-offset:2px}
.rd-marks{display:grid;gap:8px}.rd-marks img{max-width:100%;max-height:96px;object-fit:contain}.rd-marks .rd-row{flex-wrap:wrap}.rd-marks p{white-space:pre-wrap;margin:4px 0}.rd-marks .rd-result{padding:8px}.rd-marks .rd-result[aria-current],.rd-marks .rd-result:hover{background:var(--hover)}.rd-foot button{white-space:normal}
`
export function makePanels(React,TextLayer){
 const {createElement:h,useRef,useState,useEffect}=React
 const btn=(title,onClick,extra={})=>h('button',{type:'button',title,onClick,...extra},title)
 const swatches=(color,choose)=>Object.entries(colors).slice(0,4).map(([id,[name,bg]])=>h('button',{key:id,type:'button',title:name+'高亮','aria-label':name+'高亮','aria-pressed':color===id,className:'rd-swatch',onClick:()=>choose(id)},h('i',{style:{background:bg}})))
 function Layer({m,s,frame,work,inputActions,busy}){
  const root=useRef(),text=useRef(),drag=useRef(),[preview,setPreview]=useState(null),v=frame.view
  const choose=data=>work(()=>m.select(data))
  useEffect(()=>{
   let cancelled=false,layer,timer,clear=()=>{};const node=text.current;node.replaceChildren()
   node.style.setProperty('--total-scale-factor',String(v.scale*v.userUnit||v.scale))
   async function render(){
    const content=await frame.pdfPage.getTextContent();if(cancelled)return
    layer=new TextLayer({textContentSource:content,container:node,viewport:v});await layer.render();if(cancelled)return
    m.textSelector=query=>locateText(root.current,v,s.page,query)
    if(s.focusQuery){
     try{
      const hit=locateText(root.current,v,s.page,s.focusQuery,s.occurrence??0)
      const el=root.current.closest('.rd-paper'),[x,y]=bounds(v,hit.rects[0])
      el.scrollTop=Math.max(0,y-el.clientHeight*.32);el.scrollLeft=Math.max(0,x-40)
      const highlights=hit.rects.map(r=>{
       const item=document.createElement('div');item.className='rd-hit'
       for(const [k,val] of Object.entries(style(bounds(v,r))))item.style[k]=val+'px'
       root.current.append(item);return item
      })
      clear=()=>highlights.forEach(item=>item.remove());timer=setTimeout(clear,4000)
     }catch{m.set({status:'已到目标页，无法精确定位文字。'})}
    }
   }
   render().catch(()=>{if(!cancelled)m.set({status:'文字层不可用，仍可框选。'})})
   const release=()=>{
    const sel=window.getSelection();if(!sel?.rangeCount||sel.isCollapsed||!node.contains(sel.anchorNode)||!node.contains(sel.focusNode))return
    try{const data=rangeData(sel.getRangeAt(0),root.current,v,s.page);sel.removeAllRanges();choose(data)}catch{}
   }
   document.addEventListener('pointerup',release);node.addEventListener('keyup',release)
   return ()=>{cancelled=true;clearTimeout(timer);clear();layer?.cancel();m.textSelector=null;document.removeEventListener('pointerup',release);node.removeEventListener('keyup',release);queueMicrotask(()=>{try{TextLayer.cleanup()}catch{}})}
  },[frame,s.focusId])
  useEffect(()=>{
   const mark=s.activeMark||s.selection
   if(mark){const [x,y]=bounds(v,mark.rects[0]),el=root.current.closest('.rd-paper');if(s.activeMark||y<el.scrollTop||y>el.scrollTop+el.clientHeight-100){el.scrollTop=Math.max(0,y-el.clientHeight*.32);el.scrollLeft=Math.max(0,x-40)}}
  },[s.activeMark,s.selection,frame])
  // Clicking away starts a new selection or dismisses the old one, except while using the selection toolbar.
  useEffect(()=>{
   if(!s.selection||s.draft||s.boxMode)return
   const dismiss=e=>{
    if(e.button!==0||!e.target?.closest||e.target.closest('.rd-float,.rd-pin'))return
    void choose(null)
   }
   document.addEventListener('pointerdown',dismiss,true)
   return ()=>document.removeEventListener('pointerdown',dismiss,true)
  },[s.selection,s.draft,s.boxMode])
  const point=e=>{const b=root.current.getBoundingClientRect();return [Math.min(v.width,Math.max(0,e.clientX-b.left)),Math.min(v.height,Math.max(0,e.clientY-b.top))]}
  const area={className:'rd-overlay'+(s.boxMode?' rd-boxing':''),onPointerDown:e=>{if(!s.boxMode||e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current=point(e)},onPointerMove:e=>{if(drag.current)setPreview(sorted([...drag.current,...point(e)]))},onPointerCancel:()=>{drag.current=null;setPreview(null)},onPointerUp:e=>{
   if(!s.boxMode||!drag.current)return;const r=sorted([...drag.current,...point(e)]);drag.current=null;setPreview(null)
   if(r[2]-r[0]>3&&r[3]-r[1]>3)choose({page:s.page,kind:'area',rects:[pdfBox(v,r)],text:''})
  }}
  const sel=s.selection
  let floating
  if(sel&&!s.draft){
   const [x,y,,b]=bounds(v,sel.rects.at(-1))
   const copy=()=>work(async()=>{if(sel.kind==='text')await navigator.clipboard.writeText(sel.text);else{const c=await cropPage(frame.doc,sel);const blob=await new Promise(r=>c.toBlob(r));await navigator.clipboard.write([new ClipboardItem({'image/png':blob})])}m.set({status:'已复制'})})
   const quote=()=>work(()=>{const {text,summary}=selectionQuote({path:s.path,version:s.version,selection:sel});if(!inputActions?.insertQuote?.(text,summary))throw Error('请切换到普通对话模式再引用。')})
   floating=h('div',{className:'rd-float',style:{left:Math.max(0,Math.min(x,v.width-350)),top:b+90<v.height?b+6:Math.max(0,y-88)}},
    swatches('',color=>{if(!busy)work(()=>m.run({action:'annotation_add',color},s))}),
    btn('批注',()=>m.set({panel:'marks',draft:{...sel,color:'none',note:''}})),btn('复制',copy),btn('引用',quote),btn('取消',()=>choose(null)))
  }
  return h('div',{ref:root,style:{position:'absolute',inset:0}},h('div',{className:'rd-text',ref:text}),h('div',area,
   s.marks.filter(x=>x.page===s.page).map(mark=>{
    const [x,y]=bounds(v,mark.rects[0]);return h(React.Fragment,{key:mark.id},mark.rects.map((r,i)=>h('i',{key:i,className:s.activeMark?.id===mark.id?'rd-active':'',style:{...style(bounds(v,r)),background:colors[mark.color][1]}})),!s.draft&&!s.boxMode&&btn('✎',()=>m.set({panel:'marks',activeMark:mark,draft:mark}),{className:'rd-pin',title:mark.note||'编辑高亮','aria-label':'编辑标记 '+(mark.note||mark.text).slice(0,30),style:{left:Math.max(0,x-20),top:Math.max(0,y-3)}}))
   }),sel?.rects.map((r,i)=>h('i',{key:i,className:'rd-selection',style:style(bounds(v,r))})),preview&&h('i',{className:'rd-preview',style:style(preview)})),floating)
 }
 function Thumb({doc,item}){
  const ref=useRef();useEffect(()=>{const node=ref.current,observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();cropPage(doc,item).then(c=>{if(node.isConnected)node.src=c.toDataURL()}).catch(()=>{})}});observer.observe(node);return()=>observer.disconnect()},[doc,item]);return h('img',{ref,alt:'标记区域'})
 }
 function Marks({m,s,work,busy,close,narrow}){
  const [q,search]=useState(''),[color,filter]=useState(''),[type,kind]=useState(''),draft=s.draft
  const run=a=>work(()=>m.run(a,s)),edit=data=>m.set({draft:{...draft,...data}})
  const list=s.marks.filter(x=>(!color||x.color===color)&&(!type||(type==='note'?!!x.note:type==='highlight'?x.color!=='none':x.kind===type))&&(x.note+' '+x.text).toLowerCase().includes(q.toLowerCase()))
  return h('div',{className:'rd-marks'},draft?h('form',{onSubmit:e=>{e.preventDefault();run({action:draft.id?'annotation_update':'annotation_add',id:draft.id,rev:draft.rev,color:draft.color,note:draft.note})}},
   h('small',null,'第 '+draft.page+' 页'),draft.text?h('p',null,draft.text):h(Thumb,{doc:m.doc(),item:draft}),
   h('div',{className:'rd-row'},swatches(draft.color,c=>edit({color:c})),btn('仅批注',()=>edit({color:'none'}),{'aria-pressed':draft.color==='none'})),
   h('textarea',{'aria-label':'批注内容',placeholder:'写下你的想法…',value:draft.note,maxLength:10000,onChange:e=>edit({note:e.target.value})}),
   h('div',{className:'rd-row'},h('button',{className:'rd-primary',disabled:busy},'保存批注'),btn('取消',()=>m.set({draft:null})),draft.id&&btn('删除',()=>run({action:'annotation_remove',id:draft.id,rev:draft.rev}),{disabled:busy})),h('small',null,s.draftUnsaved?'草稿未能暂存，请先保存':'草稿已暂存，尚未写入工作区')):
   h(React.Fragment,null,h('input',{type:'search',value:q,onChange:e=>search(e.target.value),placeholder:'搜索批注和摘录','aria-label':'搜索批注和摘录'}),
    h('select',{value:type,'aria-label':'标记类型',onChange:e=>kind(e.target.value)},Object.entries({'':'全部标记',highlight:'高亮',note:'有批注',area:'区域',text:'文字'}).map(([k,t])=>h('option',{key:k,value:k},t))),
    h('div',{className:'rd-row'},btn('全部',()=>filter('')),swatches(color,c=>filter(color===c?'':c))),
    !s.marks.length&&s.related?.map(x=>btn('从 '+x.path+' 复制 '+x.count+' 条标记',()=>run({action:'annotation_import',id:x.id}),{key:x.id,disabled:busy,className:'rd-item'})),
    !list.length&&h('p',{className:'rd-muted'},s.marks.length?'未找到匹配标记':'选中文字或框选区域，即可高亮和批注。'),
    list.map(x=>h('article',{className:'rd-result',key:x.id,'aria-current':s.activeMark?.id===x.id?'true':undefined},h('small',null,'第 '+x.page+' 页 · '+colors[x.color][0]),x.text?h('p',null,x.text):h(Thumb,{doc:m.doc(),item:x}),x.note&&h('p',null,x.note),h('div',{className:'rd-row'},btn('定位',async()=>{if(await run({action:'annotation_open',id:x.id})&&narrow)close()}),btn('编辑',()=>m.set({draft:x})),btn('删除',()=>run({action:'annotation_remove',id:x.id,rev:x.rev}),{disabled:busy}))))),
   btn('刷新批注',()=>run({action:'annotation_list'})),s.canUndo&&!draft&&btn('撤销标记操作',()=>run({action:'undo'})))
 }
 return {Layer,Marks}
}
