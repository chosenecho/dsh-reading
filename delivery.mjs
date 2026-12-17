async function retry(call,action,data){
  for(let attempt=1;;attempt++){
    try{return await call(action,data)}catch(error){
      if(attempt===3)throw error
      await new Promise(resolve=>setTimeout(resolve,150*attempt))
    }
  }
}

export async function pollReader(call,active,execute){
  const job=await call('poll')
  if(!job.id||!active())return
  // One token per delivery attempt, reused only for transport retries.
  const token=crypto.getRandomValues(new Uint32Array(4)).join('-')
  const claim={id:job.id,token}
  if(!(await retry(call,'claim',claim)).claimed)return
  let result
  try{result=await execute(job)}catch(error){result={error:error.message}}
  await retry(call,'ack',{...claim,result})
}
