export function createReaderUI(React,model,show){
 const {createElement:h,useEffect,useRef,useState,useSyncExternalStore}=React
 const css=`
.rd{--bg:var(--dsw-alias-bg-base,Canvas);--line:var(--dsw-alias-border-l1,#8885);--hover:var(--dsw-alias-interactive-bg-hover,#8882);--accent:var(--dsw-alias-link,LinkText);--shadow:var(--dsw-elevation-panel,0 4px 20px #0002);height:100%;display:flex;flex-direction:column;min-width:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary,CanvasText);background:var(--bg);container-type:inline-size;position:relative;isolation:isolate}
.rd *{box-sizing:border-box;min-width:0}.rd :is(button,input,select,textarea){font:inherit;color:inherit}.rd button,.rd-group,.rd-bar,.rd-foot,.rd-row{display:flex;align-items:center;gap:4px}
.rd button{justify-content:center;gap:6px;min-height:32px;min-width:32px;padding:4px 8px;border:0;border-radius:6px;background:transparent;cursor:pointer;white-space:nowrap}
.rd button:hover:not(:disabled),.rd button:is([aria-pressed=true],[aria-expanded=true],[aria-current=page]){background:var(--hover)}.rd button:active:not(:disabled){box-shadow:inset 0 0 0 1px currentColor}.rd button:disabled{opacity:.4;cursor:default}.rd :focus-visible{outline:2px solid currentColor;outline-offset:-2px}.rd svg{width:16px;height:16px;flex:none}
.rd :is(input,select,textarea){background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:5px 8px}.rd select{padding-inline:4px}.rd input.rd-page{width:46px;text-align:center;padding-inline:2px}.rd small,.rd-muted{font-size:12px;color:var(--dsw-alias-label-secondary,inherit)}
.rd-bar{padding:8px;gap:8px;border-bottom:1px solid var(--line);flex-wrap:wrap}.rd-group{gap:2px;flex-wrap:wrap}.rd-tools{margin-left:auto}.rd-bar small{font-variant-numeric:tabular-nums;white-space:nowrap}.rd-zoom{border-inline:1px solid var(--line);padding-inline:8px}
.rd-menu{position:absolute;right:8px;top:46px;z-index:5;max-height:calc(100% - 48px);max-width:calc(100% - 16px);overflow:auto;display:grid;gap:4px;padding:8px;border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);background:var(--dsw-alias-bg-popup,var(--bg))}.rd-menu>button{justify-content:flex-start}.rd-menu form{border-top:1px solid var(--line);padding-top:8px;width:184px}
.rd-main{flex:1;min-height:0;position:relative;display:flex;overflow:hidden}.rd-paper{flex:1;overflow:auto;overflow-anchor:none;scrollbar-gutter:stable;padding:16px;background:color-mix(in srgb,currentColor 4%,transparent)}.rd-sheet{position:relative;width:max-content;margin:auto}.rd canvas{display:block;max-width:none;box-shadow:var(--shadow)}.rd-hit{position:absolute;pointer-events:none;background:color-mix(in srgb,var(--accent) 20%,transparent);border-bottom:2px solid var(--accent)}
.rd-side{width:264px;max-width:100%;overflow:auto;border-right:1px solid var(--line);padding:0 12px 16px;background:var(--bg);flex:none;overflow-wrap:anywhere}.rd-side header{position:sticky;top:0;background:var(--bg);justify-content:space-between;padding:8px 0;z-index:1}.rd-side h3{font-size:14px;margin:0}.rd-side form,.rd-menu form,.rd label{display:flex;flex-direction:column;gap:8px}.rd label{gap:4px}.rd-result{padding:8px 0;border-bottom:1px solid var(--line)}.rd-result p{margin:4px 8px;white-space:pre-wrap}.rd button.rd-item{justify-content:flex-start;width:100%;white-space:normal;text-align:left;overflow-wrap:anywhere}.rd button[aria-current=page]{box-shadow:inset 3px 0 var(--accent);font-weight:600}.rd mark{color:inherit;background:color-mix(in srgb,var(--accent) 18%,transparent);text-decoration:underline;font-weight:600}.rd-side .rd-row>.rd-item{flex:1 1 0;width:0}.rd-side .rd-row>button[aria-label="书签更多操作"]{flex:0 0 32px;width:32px;padding:4px}.rd-side button[aria-label="书签更多操作"] .rd-label{display:none}.rd-side ul{padding:0;list-style:none;margin:0}.rd-side ul ul{margin-left:12px;border-left:1px solid var(--line)}.rd-side summary{cursor:pointer;padding:6px}
.rd-foot{min-height:36px;padding:4px 8px;border-top:1px solid var(--line);font-size:12px;flex-wrap:wrap;overflow-wrap:anywhere}.rd-status{flex:1 1 100px}.rd-error{color:var(--dsw-alias-state-error-primary,inherit);font-weight:600}.rd-empty{margin:auto;max-width:300px;text-align:center;padding:40px 16px}.rd-empty h2{font-size:18px;font-weight:500}.rd-empty button{margin:auto}.rd button.rd-primary{border:1px solid var(--line)}.rd-mask{display:none}
@container (max-width:990px){.rd-bar .rd-label{display:none}}
@container (max-width:620px){.rd-side{position:absolute;inset:0 auto 0 0;z-index:3;width:min(300px,90%);box-shadow:var(--shadow)}.rd-mask{display:block;position:absolute;inset:0;background:var(--dsw-alias-bg-mask-1,#0005);z-index:2}.rd-bar{gap:2px;padding:8px 4px}.rd-paper{padding:12px}.rd-group{gap:0}}

.rd button:not(.dd-swatch){font:inherit;border-radius:9px;cursor:pointer;color:inherit;border:0;background:transparent}
.rd button:not(.dd-swatch):enabled:hover{background:var(--dsw-alias-interactive-bg-hover)}
.rd button:disabled{cursor:default;opacity:.5}
.rd :is(button,input):focus-visible{outline:2px solid var(--dsw-alias-label-secondary);outline-offset:-2px}
.rd :is(.rd-side input,.rd-side textarea,.rd-side select,.rd-menu input,.rd-menu textarea,.rd-menu select){box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:inherit;font:inherit;padding:8px 12px;width:100%;height:40px}
.rd :is(.rd-primary):not(.dd-swatch){background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted);padding:0 16px;min-height:36px;font-weight:500}
.rd :is(.rd-primary):not(.dd-swatch):hover:enabled{background:var(--dsw-alias-button-primary-hover)}
.rd-empty{text-align:center;margin:auto;width:min(100%,340px);font-size:14px;line-height:1.55}
.rd-empty>svg{display:block;margin:auto;color:var(--dsw-alias-label-secondary);width:34px;height:34px}
.rd-empty h2{margin:14px 0 6px;font-size:20px;font-weight:600}

.rd-menu{background:var(--dsw-alias-button-floating-fill);border-radius:14px;box-shadow:var(--dsw-elevation-panel)}
.rd-paper:has(.rd-empty){display:flex;background:var(--bg);scrollbar-gutter:auto}
.rd-empty{width:min(100%,478px);max-width:none;padding:24px 0;flex:none}
.rd-picker{text-align:left;font-size:13px;line-height:1.5}
.rd-empty .rd-picker{margin-top:20px}
.rd-picker .rd-row{gap:8px;margin-bottom:6px}
.rd-picker .rd-row button{margin:0 0 0 auto}
.rd-picker .rd-find{position:relative;margin-bottom:8px}
.rd-find>svg{position:absolute;left:12px;top:12px;color:var(--dsw-alias-label-secondary,inherit);pointer-events:none}
.rd .rd-picker input[type=search]{width:100%;height:40px;padding:8px 12px 8px 36px;border:1px solid var(--dsw-alias-border-l2,var(--line));border-radius:10px;background:var(--dsw-alias-bg-layer-1,var(--bg))}
.rd button.rd-file{width:100%;white-space:normal;text-align:left;gap:10px;padding:10px 8px;overflow-wrap:anywhere}
.rd-file>svg{width:20px;height:20px;color:var(--dsw-alias-label-secondary,inherit)}
.rd-file>span{flex:1}.rd-file small{display:block;margin-top:2px}
.rd-file>small{flex:none}.rd .rd-picker button.rd-file[aria-current=true]{background:var(--hover)}
.rd-picker .rd-message{text-align:center;padding:20px 0}.rd-message button{margin:6px auto}
.rd-side .rd-file{padding-inline:4px;gap:6px}
.rd:has(.rd-empty) .rd-bar{display:none}
.rd textarea{min-height:84px;resize:vertical}.rd :is(input,textarea,select):disabled{opacity:.5;cursor:default}.rd :is(input,textarea,select)[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}.rd :is(input,textarea,select):focus-visible{outline:2px solid var(--dsw-alias-label-secondary);outline-offset:2px}@media(pointer:coarse){.rd button{min-height:40px}}
`
;

 const icons={file:'M5 2h9l6 6v14H5z M14 2v6h6 M9 13h7 M9 17h5',refresh:'M20 10a8 8 0 1 0-1 7 M20 4v6h-6',book:'M12 6C9 4 6 4 2 5v14q6-2 10 0 4-2 10 0V5q-6-1-10 1v13',prev:'m15 18-6-6 6-6',next:'m9 18 6-6-6-6',search:'M21 21l-5-5 M19 10a9 9 0 1 1-18 0 9 9 0 0 1 18 0',bookmark:'M6 3h12v18l-6-4-6 4z',open:'M3 7h7l2-3h9v15H3z',quote:'M8 5H3v7h5V5zm0 7c0 5-5 6-5 6 M21 5h-5v7h5V5zm0 7c0 5-5 6-5 6',close:'m6 6 12 12 M6 18 18 6',outline:'M8 5h13 M8 12h13 M8 19h13 M3 5h1 M3 12h1 M3 19h1',more:'M5 12h1 M11 12h1 M17 12h1',back:'M9 4 4 9l5 5 M4 9h10a6 6 0 0 1 0 12'}
 const icon=name=>h('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:icons[name]}))
 const highlighted=(text,terms=[])=>{const words=[...new Set(terms.filter(t=>typeof t==='string'&&t))].sort((a,b)=>b.length-a.length);if(!words.length)return text;const re=new RegExp('('+words.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','giu');return String(text??'').split(re).map((t,i)=>i%2?h('mark',{key:i},t):t)}
 function PDFPicker({m,path,disabled,choose}){
  const [query,setQuery]=useState(''),[revision,refresh]=useState(0)
  const [result,setResult]=useState({files:[],loading:true})
  useEffect(()=>{
   const controller=new AbortController(),{signal}=controller
   setResult(prev=>({...prev,loading:true,error:false}))
   m.call('list',{currentPath:path},signal).then(data=>{
    if(!signal.aborted)setResult(data)
   }).catch(()=>{if(!signal.aborted)setResult({files:[],error:true})})
   return ()=>controller.abort()
  },[m,path,revision])
  const filter=query.trim().toLowerCase().replaceAll(String.fromCharCode(92),'/')
  const files=result.files.filter(file=>file.path.toLowerCase().includes(filter))
  const retry=()=>refresh(n=>n+1)
  let message
  if(result.error)message=['无法读取工作区文件。',h('button',{type:'button',onClick:retry},'重试')]
  else if(result.loading&&!files.length)message=['正在查找 PDF…']
  else if(!result.files.length)message=[result.skipped?'可访问的目录中暂无 PDF':'工作区中暂无 PDF',h('p',{className:'rd-muted'},'将 PDF 放入当前工作区后，点击刷新。')]
  else if(!files.length)message=['没有匹配的 PDF',h('button',{type:'button',onClick:()=>setQuery('')},'清除搜索')]
  return h('div',{className:'rd-picker'},
   h('div',{className:'rd-row'},!path&&h('strong',null,'工作区 PDF'),
    h('small',{'aria-live':'polite'},result.loading?'查找中…':result.error?'':files.length+' 份'),
    h('button',{type:'button',onClick:retry,disabled:!!result.loading,'aria-label':'刷新 PDF 列表',title:'刷新 PDF 列表'},icon('refresh'))),
   h('div',{className:'rd-find'},icon('search'),h('input',{type:'search','aria-label':'搜索文件名或目录',placeholder:'搜索文件名或目录',value:query,onChange:e=>setQuery(e.target.value)})),
   !!result.skipped&&h('small',null,'有 '+result.skipped+' 个目录无法读取'),
   message&&h('div',{className:'rd-message'},...message),
   files.map(file=>{
    const split=file.path.lastIndexOf('/'),name=file.path.slice(split+1),dir=split<0?'工作区根目录':file.path.slice(0,split)
    const size=!Number.isFinite(file.size)?'':file.size>=1048576?(file.size/1048576).toFixed(1)+' MiB':Math.ceil(file.size/1024)+' KiB'
    const note=file.tooLarge?'超过 64 MiB':file.current?'阅读中':''
    return h('button',{type:'button',key:file.path,title:file.path,className:'rd-file',disabled:disabled||file.tooLarge,'aria-current':file.current||undefined,onClick:()=>choose(file)},
     icon('file'),h('span',null,name,h('small',null,[dir,note||path&&size].filter(Boolean).join(' · '))),!path&&size&&h('small',null,size))
   }))
 }
 return function Reader({sessionId,inputActions}){
  const m=model(sessionId),s=useSyncExternalStore(m.subscribe,m.snapshot),root=useRef(),box=useRef(),canvas=useRef(),trigger=useRef(),jump=useRef(),aside=useRef(),menuButton=useRef(),menuBox=useRef(),menuTrigger=useRef(),painted=useRef()
  const [size,setSize]=useState([0,0]),[narrow,setNarrow]=useState(false),[query,setQuery]=useState(''),[title,setTitle]=useState(''),[note,setNote]=useState(''),[editing,setEditing]=useState(null),[undo,setUndo]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[menu,setMenu]=useState(null),[range,setRange]=useState(['1','1']),[percent,setPercent]=useState(null),[renderError,setRenderError]=useState(''),[revision,setRevision]=useState(0),[hits,setHits]=useState([]),[rendering,setRendering]=useState(false)
  const work=async fn=>{setError('');setBusy(true);try{return await fn()}catch(e){setError(e.message||String(e))}finally{setBusy(false)}}
  const dismissMenu=(focus=true)=>{setMenu(null);if(focus)menuTrigger.current?.focus()}
  const close=()=>{m.set({panel:null});if(trigger.current?.isConnected)trigger.current.focus();else menuButton.current?.focus()}
  const panel=(name,e)=>{trigger.current=e?.currentTarget||menuButton.current;setMenu(null);m.set({panel:s.panel===name?null:name})}
  const toggleMenu=(name,e)=>{menuTrigger.current=e.currentTarget;setMenu(menu===name?null:name)}
  const button=(label,fn,ic,disabled=false,extra={})=>h('button',{type:'button',onClick:fn,disabled,title:label,'aria-label':label,...extra},ic&&icon(ic),h('span',{className:ic?'rd-label':undefined},label))
  const locate=(page,meta={})=>m.locate?m.locate(page,meta):m.page(page)
  const bookmarks=async(target=m.snapshot())=>{const r=await m.call('bookmark',{args:{action:'bookmark_list',path:target.path},view:target});if(m.snapshot().path===target.path)m.set({bookmarks:r.bookmarks});return r.bookmarks}
  const bookmark=async(args,target=m.snapshot())=>{const r=await m.call('bookmark',{args:{path:target.path,...args},view:target});await bookmarks(target);return r}
  useEffect(()=>{if(jump.current)jump.current.value=s.page},[s.page,s.path])
  useEffect(()=>{const o=new ResizeObserver(xs=>{for(const x of xs){if(x.target===box.current)setSize([x.contentRect.width,x.contentRect.height]);if(x.target===root.current)setNarrow(x.contentRect.width<=620)}});if(box.current)o.observe(box.current);if(root.current)o.observe(root.current);return()=>o.disconnect()},[])
  useEffect(()=>{if(!s.panel)return;const el=aside.current?.querySelector('input,textarea,button');if(el&&(root.current?.contains(document.activeElement)||document.activeElement===document.body))el.focus()},[s.panel])
  useEffect(()=>{if(!narrow&&menu==='more')setMenu(null)},[narrow,menu])
  useEffect(()=>{if(menu)menuBox.current?.querySelector('button,input')?.focus()},[menu])
  useEffect(()=>{if(!menu)return;const outside=e=>{if(!menuBox.current?.contains(e.target)&&!menuTrigger.current?.contains(e.target))setMenu(null)};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside)},[menu])
  useEffect(()=>{setUndo(null);setEditing(null);setHits([]);setError('')},[s.path])
  // Commit a detached render only when complete. Failed or cancelled renders retain the previous image.
  useEffect(()=>{let task,cancel=false;const doc=m.doc(),el=box.current;if(!doc||!canvas.current||!size[0])return
   const before=painted.current,same=before?.doc===doc&&before.page===s.page,anchor={left:el.scrollLeft,top:el.scrollTop,width:before?.width||1,height:before?.height||1}
   setRendering(true);setRenderError('')
   async function render(){try{const p=await doc.getPage(s.page);if(cancel)return;const b=p.getViewport({scale:1}),padding=narrow?24:32,scale=s.fit==='page'?Math.min((size[0]-padding)/b.width,(size[1]-padding)/b.height):s.fit==='actual'?1:(size[0]-padding)/b.width,v=p.getViewport({scale:Math.max(.1,scale)*(s.zoom||1)}),ratio=Math.min(globalThis.devicePixelRatio||1,2),off=document.createElement('canvas');off.width=Math.ceil(v.width*ratio);off.height=Math.ceil(v.height*ratio)
    task=p.render({canvasContext:off.getContext('2d'),viewport:v,transform:[ratio,0,0,ratio,0,0]});await task.promise;if(cancel)return
    const c=canvas.current;c.width=off.width;c.height=off.height;c.style.width=v.width+'px';c.style.height=v.height+'px';c.getContext('2d').drawImage(off,0,0);c.setAttribute('aria-label','PDF 第 '+s.page+' 页');painted.current={doc,page:s.page,width:v.width,height:v.height};setPercent(Math.round(v.scale*100));setHits([])
    if(same){el.scrollLeft=anchor.left*v.width/anchor.width;el.scrollTop=anchor.top*v.height/anchor.height}else{el.scrollLeft=0;el.scrollTop=0}setRendering(false)
    // Mark complete text-item rectangles only when PDF coordinates are reliable.
    const candidate=s.search?.candidates?.find(c=>c.page===s.page),terms=candidate?.matched||[]
    if(terms.length){try{const content=await p.getTextContent();if(cancel)return;const rects=[];for(const item of content.items){if(!item.str||!Array.isArray(item.transform)||item.transform.length!==6||item.dir==='ttb'||!terms.some(t=>item.str.toLocaleLowerCase().includes(t.toLocaleLowerCase())))continue;const [a,b,c,d,e,f]=item.transform;if(![a,b,c,d,e,f,item.width,item.height].every(Number.isFinite)||Math.abs(b)>1e-6||Math.abs(c)>1e-6||!v.convertToViewportRectangle)continue;const points=v.convertToViewportRectangle([e,f,e+item.width,f+item.height]),left=Math.min(points[0],points[2]),top=Math.min(points[1],points[3]),width=Math.abs(points[2]-points[0]),height=Math.abs(points[3]-points[1]);if(width>0&&height>0&&left>=0&&top>=0&&left+width<=v.width+1&&top+height<=v.height+1)rects.push({left,top,width,height})}if(!cancel)setHits(rects)}catch{/* Unsupported layouts and image-only pages stay at page-level location. */}}
   }catch(e){if(!cancel&&e.name!=='RenderingCancelledException'){setRenderError(e.message||String(e));setRendering(false)}}}
   void render();return()=>{cancel=true;task?.cancel()}
  },[s.path,s.version,s.page,s.zoom,s.fit,s.search,size[0],size[1],narrow,revision])
  const quote=pages=>{const snap=m.snapshot();if(!pages.length||pages.length>4||pages.some(p=>!Number.isInteger(p)||p<1||p>snap.total)){setError('请输入有效文件页序，每次最多引用 4 页。');return}const text='阅读引用 '+JSON.stringify({path:snap.path,version:snap.version,pages})+'。请以这些文件页序为准，使用 reading_document pages 获取原文后回答。';if(inputActions?.insertQuote?.(text,{label:'第 '+pages.join('–')+' 页',title:snap.path+' · 第 '+pages.join('–')+' 页',body:text})){dismissMenu()}else setError('请切换到普通对话模式再引用页面。')}
  const submitJump=e=>{e.preventDefault();const n=Number(jump.current.value.trim());if(!Number.isInteger(n)||n<1||n>s.total){setError('请输入 1–'+s.total+' 之间的文件页序');jump.current.setAttribute('aria-invalid','true');return}jump.current.removeAttribute('aria-invalid');void work(()=>locate(n,{source:'page-input'}))}
  const zoomControls=()=>h('div',{className:'rd-group',role:'group','aria-label':'缩放'},h('select',{'aria-label':'页面缩放',value:s.fit||'width',disabled:!s.total,onChange:e=>m.set({fit:e.target.value,zoom:1})},h('option',{value:'width'},'适合宽度'),h('option',{value:'page'},'整页'),h('option',{value:'actual'},'100%')),button('缩小',()=>m.set({zoom:Math.max(.5,(s.zoom||1)-.25)}),null,!s.total),h('small',{'aria-label':'实际缩放比例'},percent===null?'—':percent+'%'),button('放大',()=>m.set({zoom:Math.min(3,(s.zoom||1)+.25)}),null,!s.total))
  const outline=(items,depth=0)=>h('ul',null,(items||[]).map((x,i)=>h('li',{key:i},h('div',{className:'rd-row'},button(x.title||'未命名章节',()=>work(()=>locate(x.page,{source:'outline'})),null,!Number.isInteger(x.page),{className:'rd-item','aria-current':x.page===s.page?'page':undefined}),Number.isInteger(x.page)&&h('small',null,x.page)),x.items?.length&&depth<30?h('details',{open:true},h('summary',null,'子章节'),outline(x.items,depth+1)):null)))
  let side=null
  const picker=h(PDFPicker,{key:sessionId,m,path:s.path,disabled:busy||!!s.loading,choose:file=>{
   if(file.current){close();return}
   void work(()=>m.open(file.path,()=>{
    if(m.snapshot().panel==='open')close()
    show(sessionId)
   }))
  }})
  if(s.panel==='open')side=picker
  if(s.panel==='outline')side=s.outline?.length?outline(s.outline):h('p',{className:'rd-muted'},busy?'读取目录中…':'无内嵌目录')
  if(s.panel==='search')side=h('div',null,h('form',{onSubmit:e=>{e.preventDefault();void work(()=>m.run({action:'find',query},m.snapshot(),()=>show(sessionId)))}},h('label',null,'原文关键词',h('input',{'aria-label':'搜索关键词',value:query,onChange:e=>setQuery(e.target.value),placeholder:'例如 bridge memory',maxLength:500,required:true})),h('button',{type:'submit',className:'rd-primary',disabled:busy||!!s.searching},s.searching||busy?'正在查找…':'查找')),s.search?h('div',{'aria-busy':!!s.searching},h('p',{className:'rd-muted'},'“'+s.search.query+'” · '+(s.search.method==='index'?'索引文字页 ':'局部检查 ')+s.search.searchedPages+' / '+s.search.total+' 页'+(s.search.complete?'':' · 部分页面未覆盖')+(s.search.method==='fallback'?' · 索引不可用，已改用局部搜索':'')+(s.searching?' · 更新中':'')),!s.search.textLayer?h('p',null,'无可搜索文字，可让 AI 看图查找。'):!s.search.candidates?.length?h('p',null,'未找到匹配内容'):s.search.candidates.map(c=>h('article',{key:c.page,className:'rd-result'},button('第 '+c.page+' 页'+(s.page===c.page?' · 当前查看':''),()=>work(()=>locate(c.page,{source:'search',query:s.search.query})),null,false,{className:'rd-item','aria-current':s.page===c.page?'page':undefined}),h('p',null,highlighted(c.snippet,c.matched)),c.matched?.length?h('small',null,'匹配词 '+c.matched.join('、')):null))):h('p',{className:'rd-muted'},'按原文关键词搜索'))
  if(s.panel==='bookmarks')side=h('div',null,button('新增书签',()=>{setEditing(null);setTitle('第 '+s.page+' 页');setNote('');m.set({panel:'save'})},'bookmark'),s.bookmarks?.length?s.bookmarks.map(b=>h('article',{key:b.id,className:'rd-result'},h('div',{className:'rd-row'},button(b.title+' · 第 '+b.page+' 页',()=>work(()=>m.run({action:'bookmark_open',id:b.id},m.snapshot(),()=>show(sessionId))),null,false,{className:'rd-item','aria-current':b.page===s.page?'page':undefined}),button('书签更多操作',e=>toggleMenu(b.id,e),'more',false,{'aria-expanded':menu===b.id})),b.note&&h('p',{className:'rd-muted'},b.note))):h('p',{className:'rd-muted'},'暂无书签'))
  if(s.panel==='save')side=h('form',{onSubmit:e=>{e.preventDefault();void work(async()=>{const target=editing?.path||s.path;await bookmark({action:editing?'bookmark_update':'bookmark_add',id:editing?.id,path:target,title,note});if(m.snapshot().path===target)m.set({panel:'bookmarks',status:'书签已保存'});setEditing(null)})}},h('label',null,'书签标题',h('input',{'aria-label':'书签标题',value:title,onChange:e=>setTitle(e.target.value),required:true,maxLength:200})),h('label',null,'备注（可选）',h('textarea',{'aria-label':'书签备注',value:note,onChange:e=>setNote(e.target.value),rows:4,maxLength:2000})),h('small',null,'文件页序 · 第 '+(editing?.page||s.page)+' 页'),h('button',{type:'submit',className:'rd-primary',disabled:busy},'保存书签'))
  let popup=null
  if(menu==='more'&&narrow)popup=zoomControls()
  if(menu==='quote')popup=h('div',null,button('引用当前页',()=>quote([s.page]),'quote'),button('引用上一页和本页',()=>quote([s.page-1,s.page]),null,s.page<2),h('form',{onSubmit:e=>{e.preventDefault();const a=Number(range[0]),b=Number(range[1]);if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||b<a||b>s.total||b-a>=4){setError('范围需在文件页序内，起始页不大于结束页，每次最多 4 页。');return}quote(Array.from({length:b-a+1},(_,i)=>a+i))}},h('label',null,'起始页',h('input',{'aria-label':'起始页',inputMode:'numeric',value:range[0],onChange:e=>setRange([e.target.value,range[1]])})),h('label',null,'结束页',h('input',{'aria-label':'结束页',inputMode:'numeric',value:range[1],onChange:e=>setRange([range[0],e.target.value])})),h('small',null,'最多引用 4 页。'),h('button',{type:'submit'},'引用范围')))
  const chosen=s.bookmarks?.find(b=>b.id===menu)
  if(chosen)popup=h('div',null,button('编辑',()=>{setEditing({...chosen,path:s.path});setTitle(chosen.title);setNote(chosen.note||'');dismissMenu(false);m.set({panel:'save'})}),button('删除',()=>{const target=m.snapshot();dismissMenu();void work(async()=>{const r=await bookmark({action:'bookmark_remove',id:chosen.id},target);if(r.removed)setUndo({...chosen,path:target.path})})},null,busy))
  const keyDown=e=>{if(e.key==='Escape'){if(menu){e.preventDefault();e.stopPropagation();dismissMenu();return}if(s.panel){e.preventDefault();e.stopPropagation();close();return}}
   if(e.key==='Tab'&&((s.panel&&narrow)||menu)){const scope=menu?menuBox.current:aside.current,els=[...(scope?.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary')||[])].filter(el=>el.getClientRects().length),first=els[0],last=els.at(-1);if(els.length&&(e.shiftKey&&document.activeElement===first||!e.shiftKey&&document.activeElement===last)){e.preventDefault();(e.shiftKey?last:first).focus()}return}
   if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing||e.target.closest('input,textarea,select,button,summary,[contenteditable]:not([contenteditable=false])')||s.panel||menu||!s.total||s.loading)return
   const actions={ArrowLeft:()=>locate(s.page-1,{source:'keyboard'}),PageUp:()=>locate(s.page-1,{source:'keyboard'}),ArrowRight:()=>locate(s.page+1,{source:'keyboard'}),PageDown:()=>locate(s.page+1,{source:'keyboard'}),Home:()=>locate(1,{source:'keyboard'}),End:()=>locate(s.total,{source:'keyboard'}),'+':()=>m.set({zoom:Math.min(3,(s.zoom||1)+.25)}),'-':()=>m.set({zoom:Math.max(.5,(s.zoom||1)-.25)})};if(actions[e.key]){e.preventDefault();void work(actions[e.key])}}
  const syncFailed=typeof s.syncStatus==='string'?/error|fail|失败|未同步/i.test(s.syncStatus):s.syncStatus?.error||s.syncStatus?.status==='error'
  return h('section',{ref:root,className:'rd','aria-label':'PDF 阅读器',onKeyDown:keyDown},h('style',null,css),h('div',{className:'rd-bar',role:'toolbar','aria-label':'阅读操作'},h('form',{className:'rd-group',onSubmit:submitJump,'aria-label':'页码导航'},button('上一页',()=>work(()=>locate(s.page-1,{source:'toolbar'})),'prev',!s.total||s.page===1),h('input',{key:s.path,ref:jump,className:'rd-page','aria-label':'页码',defaultValue:s.page,inputMode:'numeric',onBlur:()=>{jump.current.value=m.snapshot().page;jump.current.removeAttribute('aria-invalid')},disabled:!s.total}),h('small',null,'/ '+s.total),button('下一页',()=>work(()=>locate(s.page+1,{source:'toolbar'})),'next',!s.total||s.page===s.total)),!narrow&&h('div',{className:'rd-group rd-zoom'},zoomControls()),h('div',{className:'rd-group rd-tools',role:'group','aria-label':'阅读辅助'},button('切换 PDF',e=>panel('open',e),'open',!s.total,{'aria-pressed':s.panel==='open'}),button('目录',e=>{panel('outline',e);if(s.panel!=='outline')void work(()=>m.outline?.())},'outline',!s.total,{'aria-pressed':s.panel==='outline'}),button('搜索',e=>panel('search',e),'search',!s.total,{'aria-pressed':s.panel==='search'}),button('书签',e=>{panel('bookmarks',e);if(s.panel!=='bookmarks')void work(bookmarks)},'bookmark',!s.total,{'aria-pressed':s.panel==='bookmarks'}),button('引用当前页',()=>quote([s.page]),'quote',!s.total),button('引用选项',e=>{setRange([String(s.page),String(s.page)]);toggleMenu('quote',e)},'next',!s.total,{'aria-expanded':menu==='quote'}),narrow&&button('更多操作',e=>toggleMenu('more',e),'more',false,{ref:menuButton,'aria-expanded':menu==='more'}))),popup&&h('div',{className:'rd-menu',ref:menuBox,role:'dialog','aria-label':menu==='quote'?'引用选项':menu==='more'?'更多操作':'书签更多操作'},popup),h('div',{className:'rd-main'},side&&h('div',{className:'rd-mask','aria-hidden':true,onClick:close}),side&&h('aside',{ref:aside,className:'rd-side','aria-label':'阅读辅助面板',role:narrow?'dialog':undefined,'aria-modal':narrow||undefined},h('header',{className:'rd-row'},h('h3',null,({open:'工作区 PDF',outline:'目录',search:'查找内容',bookmarks:'书签',save:editing?'编辑书签':'保存位置'})[s.panel]),button('关闭面板',close,'close')),side),h('div',{ref:box,className:'rd-paper',tabIndex:0,'aria-label':'阅读页面','aria-busy':!!s.loading||rendering},s.total?h('div',{className:'rd-sheet'},h('canvas',{ref:canvas,role:'img','aria-label':'PDF 第 '+s.page+' 页'}),hits.map((r,i)=>h('div',{key:i,className:'rd-hit',style:r,'aria-hidden':true,title:'匹配词所在文字块'}))):h('div',{className:'rd-empty'},icon('book'),h('h2',null,'开始阅读'),h('p',{className:'rd-muted'},'选择一份 PDF，或告诉 AI 你想读哪一份。'),picker))),h('footer',{className:'rd-foot',role:'status','aria-live':'polite'},h('span',{className:'rd-status '+(error||renderError?'rd-error':'rd-muted')},error||renderError||(s.loading?'打开中…':rendering?'加载页面中…':s.status||(s.total?'第 '+s.page+' 页'+(s.pageLabels?.[s.page-1]?' · 印刷页码 '+s.pageLabels[s.page-1]:'')+' · 文件页序'+(s.locationNotice?' · '+s.locationNotice:''):''))),s.returnLocation&&button('返回上次位置',()=>work(()=>m.back?.()),'back'),renderError&&button('重试渲染',()=>setRevision(n=>n+1)),syncFailed&&button('重试同步',()=>work(()=>m.retrySync?.())),s.loading&&button('取消打开',()=>m.cancelOpen?.()),error&&button('清除提示',()=>setError('')),undo&&button('撤销删除',()=>work(async()=>{await bookmark({action:'bookmark_add',path:undo.path,page:undo.page,title:undo.title,note:undo.note});setUndo(null)}))))
 }
}
