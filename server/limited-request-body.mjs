// Bound both memory and waiting time while reading a public request. The size
// policy applies to actual bytes even when a Content-Length header is absent.
export async function limitedText(request,maxBytes,maxWaitMs=4000){
 const declared=request.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))return null;
 if(!request.body)return '';
 const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let timer,bytes=0,body='',finished=false;
 const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),maxWaitMs);});
 try{
  for(;;){
   const next=await Promise.race([reader.read(),timeout]);
   if(!next)return null;
   if(next.done){finished=true;return body+decoder.decode();}
   bytes+=next.value.byteLength;
   if(bytes>maxBytes)return null;
   body+=decoder.decode(next.value,{stream:true});
  }
 }catch{return null;}
 finally{
  clearTimeout(timer);
  if(!finished)void reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
}
