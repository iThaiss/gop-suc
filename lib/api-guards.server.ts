import type { NextRequest } from "next/server";

export function assertSameOrigin(request:NextRequest) {
  const configured=process.env.SITE_URL;
  const host=request.headers.get("host")||request.nextUrl.host;
  const expected=new URL(configured||`${request.nextUrl.protocol}//${host}`).origin;
  return request.headers.get("origin")===expected?expected:null;
}

export async function boundedText(request:Request,maxBytes:number) {
  if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")||!request.body||Number(request.headers.get("content-length"))>maxBytes) return null;
  const reader=request.body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let text="",length=0;
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done) break;
      length+=value.byteLength;
      if(length>maxBytes){void reader.cancel().catch(()=>{});return null;}
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  } catch {return null;}
  finally {reader.releaseLock();}
}

export async function boundedJson(request:Request,maxBytes:number) {
  const raw=await boundedText(request,maxBytes);
  try{return raw?JSON.parse(raw) as unknown:null;}catch{return null;}
}
