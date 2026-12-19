import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {defineTool} from '@deepseek-ai/dsh-tools'
import {listPDFs,readPDF,relativeName} from './core.mjs'
import {bookmarkAction} from './bookmarks.mjs'
import {readingContext} from './context.mjs'
// Desktop strips Origin/Fetch-Site after checking its application origin.
// Retain Host authentication, custom request headers and explicit origin checks.
export const name='dsh-reading'
export const inject=['webServer','workspaceFiles','fs','tools','sessions','systemPrompt']
const toolActions=['open','pages','navigate','close','bookmark_add','bookmark_list','bookmark_open','bookmark_remove','bookmark_update']
const captureActions=new Set(['open','navigate','bookmark_open','close'])
const guidance='`reading_document` reads native-text workspace PDFs and manages the reader.'
export function apply(ctx) {
  ctx.systemPrompt.section({name:'dsh-reading-guidance',order:630,text:guidance})
  const views=new Map(),turns=new WeakMap(),pending=new Map()
  ctx.on('agent/inbox/claimed',({agent,message})=>{
    if(message.source?.kind==='user') turns.set(agent.session,structuredClone(views.get(agent.session.id)??{}))
  })
  ctx.systemPrompt.context({name:'dsh-reading-view',order:510,required:true,interpolate:false,
    text:({session})=>readingContext(turns.get(session)??views.get(session?.id))})
  ctx.on('dispose',()=>{for(const job of pending.values()) job.finish({error:'阅读插件已关闭'})})
  ctx.effect(()=>ctx.tools.register(defineTool({
    name:'reading_document',host:'independent',
    description:'Native-text workspace PDF reader; no OCR or images.\nopen(path, page?): show a PDF at 1-based page (omitted: keep current page for the same file, else page 1).\npages(page?, relative?): one page\'s text (max 20k chars; truncated:true if longer); does not move the view; defaults to the message-time page.\nnavigate(page?, relative?): move to page; returns the actual page.\npages/navigate: page XOR relative; page is absolute 1-based; relative is any integer offset from the message-time page, clamped to the first/last page; optional path must match the open PDF.\nclose(): hide the reader.\nBookmarks: bookmark_add/list/open/remove/update; id, title, note, path, page; path/page default to the message-time view.\npages/navigate require an open, visible reader.',
    parameters:{action:{type:'string',enum:toolActions,required:true},path:{type:'string'},title:{type:'string'},note:{type:'string'},id:{type:'string'},page:{type:'integer'},relative:{type:'integer'}},
    output:{schema:{type:'object',additionalProperties:true},render:(_,value)=>[{type:'text',text:JSON.stringify(value)}]},
    async execute(args,{agent,signal}) {
      const sid=agent?.session?.id
      if(!sid) return {error:'缺少会话'}
      if(!toolActions.includes(args?.action)) return {error:'未知操作'}
      if(pending.has(sid)) return {error:'阅读器正在处理请求，请稍后重试'}
      const turn=turns.get(agent.session)??views.get(sid)??{}
      const result=await new Promise(resolve=>{
        const id=randomUUID(),controller=new AbortController(),deadline=Date.now()+45000
        const finish=value=>{
          if(pending.get(sid)?.id!==id)return
          controller.abort();clearTimeout(timer);signal?.removeEventListener('abort',abort);pending.delete(sid);resolve(value)}
        const abort=()=>finish({error:'请求已取消'})
        const timer=setTimeout(()=>finish({error:'阅读页面未响应，请保持当前会话界面在线后重试'}),45000)
        pending.set(sid,{id,args,turn,finish,controller,deadline})
        signal?.addEventListener('abort',abort,{once:true})
        if(signal?.aborted) abort()
      })
      if(result&&!result.error&&captureActions.has(args.action)&&views.has(sid)) turns.set(agent.session,structuredClone(views.get(sid)))
      return result
    }
  })))
  const worker=awaitableWorker()
  function awaitableWorker(){return readFile(new URL('./pdf.worker.mjs',import.meta.url))}
  ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/ka-reading-worker',auth:'required',async handler(req,res){
    res.setHeader('Content-Type','text/javascript');res.setHeader('Cache-Control','private, max-age=3600');res.end(await worker)
  }}))
  ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/ka-reading',auth:'required',async handler(req,res){
    res.setHeader('Cache-Control','no-store')
    if(req.method!=='POST'||req.headers['x-ka-reading']!=='1'||(req.headers['sec-fetch-site']!==undefined && req.headers['sec-fetch-site']!=='same-origin')||(req.headers.origin!==undefined && !['http://','https://'].some(s=>req.headers.origin===s+req.headers.host))) return res.writeHead(403).end()
    const send=v=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(v))
    try {
      const chunks=[];let size=0
      for await(const chunk of req){const buf=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=buf.length;if(size>14000000)return res.writeHead(413).end();chunks.push(buf)}
      const data=JSON.parse(Buffer.concat(chunks,size).toString('utf8')),sid=data.sessionId
      const scope=await ctx.workspaceFiles.scopeOf(sid)
      if(!scope) return send({error:'工作区不可用'})
      if(data.action==='list'){
        const controller=new AbortController()
        res.once('close',()=>controller.abort())
        return send(await listPDFs(ctx.fs,scope.workspaceRoot,data.currentPath,controller.signal))
      }
      if(data.action==='view'){
        views.set(sid,{path:typeof data.path==='string'?data.path:'',page:Number.isInteger(data.page)?data.page:1,total:Number.isInteger(data.total)?data.total:undefined,version:data.version,visible:!!data.visible,viewRevision:data.viewRevision})
        return send({ok:true})
      }
      if(data.action==='active')return send({active:!!pending.get(sid)&&pending.get(sid).id===data.jobId})
      if(data.jobId&&pending.get(sid)?.id!==data.jobId)return send({error:'操作已过期'})
      if(data.action==='bookmark') return send(await bookmarkAction(ctx,sid,data.args,data.view??views.get(sid)??{}))
      const job=pending.get(sid)
      if(data.action==='poll')return send(!job||job.token?{}:{id:job.id,args:job.args,turn:job.turn,deadline:job.deadline})
      if(data.action==='claim'){
        const {id,token}=data
        if(!job||job.id!==id||typeof token!=='string'||token.length>128||!token.trim())return send({claimed:false})
        job.token??=token
        return send({claimed:job.token===token})
      }
      if(data.action==='ack'){
        if(job?.token && job.id===data.id && job.token===data.token){
          const result=data.result
          if(!result||typeof result!=='object') throw Error('无效结果')
          job.finish(result)
        }
        return send({ok:true})
      }
      if(data.action==='load'){
        const source=await readPDF(ctx,sid,data.path)
        const root=await ctx.fs.resolve(scope.workspaceRoot),file=await ctx.fs.resolve(data.path,{cwd:scope.workspaceRoot})
        if(!await ctx.fs.contains(root,file)) throw Error('PDF 必须位于当前工作区。')
        return send({...source,path:relativeName(root,file)})
      }
      return send({error:'未知操作'})
    }catch(e){send({error:e.message??'阅读操作失败'})}
  }}))
}
