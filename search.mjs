const cache=new WeakMap()
export const normalized=s=>s.normalize('NFKC').toLowerCase().replace(/-\s*\n\s*/gu,'').replace(/\s+/gu,'')
export function rankPages(pages,query){
 if(typeof query!=='string'||!query.trim()||query.length>500)throw Error('请提供不超过 500 字的搜索关键词。')
 const terms=[...new Set(query.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[])]
 if(!terms.length)throw Error('请提供搜索关键词。')
 return pages.flatMap(({page,text})=>{
  const lower=normalized(text),matched=terms.filter(t=>lower.includes(t))
  if(!matched.length)return []
  const exact=normalized(query),term=lower.includes(exact)?exact:matched[0]
  const hits=[],offsets=[]
  for(const part of text.matchAll(/-\s*\n\s*|./gsu)){
   const n=normalized(part[0]).length
   for(let i=0;i<n;i++)offsets.push(part.index)
  }
  for(let at=lower.indexOf(term);at>=0;at=lower.indexOf(term,at+term.length)){
   const start=Math.max(0,(offsets[at]??at)-60),occurrence=hits.length
   hits.push({page,hitId:page+'-'+occurrence,occurrence,term,score:matched.length/terms.length,matched,snippet:text.slice(start,start+300)})
  }
  return hits
 }).sort((a,b)=>b.score-a.score||a.page-b.page)
}
async function extract(doc,page){
 let memo=cache.get(doc);if(!memo)cache.set(doc,memo=new Map())
 if(memo.has(page))return memo.get(page)
 const p=await doc.getPage(page),content=await p.getTextContent()
 const text=content.items.map(x=>(x.str||'')+(x.hasEOL?'\n':' ')).join('')
 if(memo.size>=128)memo.delete(memo.keys().next().value)
 if(text.length<=100000)memo.set(page,text)
 return text
}
export async function findPages(doc,query,{isCancelled=()=>false,stopped=()=>false,progress=()=>{},prior,range=[1,doc.numPages],center=1,budget=12000}={}){
 rankPages([],query)
 const [first,last]=range
 if(![first,last].every(Number.isInteger)||first<1||last>doc.numPages||first>last)throw Error('请指定有效查找范围')
 const order=Array.from({length:last-first+1},(_,i)=>i+first).sort((a,b)=>Math.abs(a-center)-Math.abs(b-center))
 const start=Date.now(),r=prior?{...prior,candidates:[...prior.candidates],failed:[...prior.failed],empty:[...prior.empty]}:{query,range,center,total:doc.numPages,searchedPages:0,candidates:[],empty:[],failed:[],textLayer:false,method:'keyword'}
 const check=()=>{if(isCancelled())throw Error('搜索已取消')}
 const snapshot=()=>({...r,candidates:[...r.candidates].sort((a,b)=>b.score-a.score||a.page-b.page),finished:r.searchedPages===order.length,complete:r.searchedPages===doc.numPages&&!r.failed.length&&!r.empty.length})
 for(let i=r.searchedPages;i<order.length;i++){
  check();if(stopped()||Date.now()-start>=budget)break
  const page=order[i]
  try{const text=await extract(doc,page);check()
   if(!text.trim())r.empty.push(page)
   else {r.textLayer=true;for(const hit of rankPages([{page,text}],query))r.candidates.push(hit)}
  }catch{check();r.failed.push(page)}
  r.searchedPages++
  if(i===0||i%10===9){progress(snapshot());await new Promise(resolve=>setTimeout(resolve,0))}
 }
 check();return snapshot()
}
