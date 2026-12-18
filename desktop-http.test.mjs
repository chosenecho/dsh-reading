// Actual HTTP handler with only the tool schema constructor substituted.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { pollReader } from './delivery.mjs'
let source=await readFile(new URL('./index.mjs',import.meta.url),'utf8')
source=source.replace("import {defineTool} from '@deepseek-ai/dsh-tools'",'const defineTool=x=>x')
source=source.replace(/from '([.][/][^']+)'/g,(_,path)=>'from '+JSON.stringify(new URL(path,import.meta.url).href))
source=source.replace("new URL('./pdf.worker.mjs',import.meta.url)",'new URL('+JSON.stringify(new URL('./pdf.worker.mjs',import.meta.url).href)+')')
const {apply}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
test('desktop forwarded POST works and cross-site writes are rejected',async t=>{
 const routes=new Map()
 apply({on(){},effect:f=>f(),tools:{register(){},include(){}},systemPrompt:{section(){},context(){}},
 workspaceFiles:{scopeOf:async()=>null},webServer:{register:r=>routes.set(r.path,r)}})
 const route=routes.get('/ka-reading');assert.equal(route.auth,'required')
 const server=createServer((req,res)=>route.handler(req,res))
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r))})
 server.listen(0,'127.0.0.1');await once(server,'listening')
 const origin='http://127.0.0.1:'+server.address().port
 const post=(headers={},method='POST')=>fetch(origin+'/ka-reading',{method,
 headers:{'Content-Type':'application/json','x-ka-reading':'1',...headers},
 ...(method==='POST'?{body:JSON.stringify({sessionId:'synthetic',action:'poll'})}:{})})
 let response=await post();assert.equal(response.status,200,'desktop forwarded POST');await response.json()
 response=await post({origin,'sec-fetch-site':'same-origin'});assert.equal(response.status,200)
 for(const headers of [{origin:'https://foreign.invalid'},{origin:'null'},{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'},{'x-ka-reading':''}]){
 response=await post(headers);assert.equal(response.status,403)}
 response=await post({},'GET');assert.equal(response.status,403)
})

test('lost poll, claim and ack responses do not lose or replay a reading operation',async t=>{
 let tool,handler
 apply({on(){},effect:f=>f(),tools:{register:x=>{tool=x}},systemPrompt:{section(){},context(){}},
  workspaceFiles:{scopeOf:async()=>true},webServer:{register:r=>{if(r.path==='/ka-reading')handler=r.handler}}})
 const sessionId='synthetic',controller=new AbortController()
 t.after(()=>controller.abort())
 const pending=tool.execute({action:'bookmark_add'},{agent:{session:{id:sessionId}},signal:controller.signal})
 async function post(action,data={}){
  let value
  const req={method:'POST',headers:{'x-ka-reading':'1'},async *[Symbol.asyncIterator](){yield JSON.stringify({sessionId,action,...data})}}
  await handler(req,{setHeader(){},writeHead(){return this},end:s=>{value=JSON.parse(s)}})
  return value
 }
 const job=await post('poll'),id=job.id
 assert.ok(id)
 await post('ack',{id,result:{wrong:true}})
 assert.deepEqual(await post('poll'),job)
 assert.equal((await post('claim',{id,token:''})).claimed,false)
 let claims=0,acks=0,runs=0
 const call=async(action,data)=>{
  if(action==='ack'&&++acks===1)throw Error('request lost')
  const response=await post(action,data)
  if(action==='claim'&&++claims===1)throw Error('response lost')
  if(action==='ack'&&acks===2)throw Error('response lost')
  return response
 }
 await pollReader(call,()=>true,async current=>{
  runs++
  assert.deepEqual(current,job)
  assert.deepEqual(await post('poll'),{})
  assert.equal((await post('claim',{id,token:'other'})).claimed,false)
  await post('ack',{id,token:'other',result:{wrong:true}})
  return {saved:true}
 })
 assert.deepEqual([claims,acks,runs],[2,3,1])
 controller.abort()
 assert.deepEqual(await pending,{saved:true})
})

test('persistent ack failure stops after three attempts without rerunning the action',async()=>{
 let runs=0,acks=0
 await assert.rejects(pollReader(async action=>{
  if(action==='poll')return {id:'job'}
  if(action==='claim')return {claimed:true}
  acks++;throw Error('offline')
 },()=>true,()=>{runs++;return {saved:true}}),/offline/)
 assert.deepEqual([runs,acks],[1,3])
})
