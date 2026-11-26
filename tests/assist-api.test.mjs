import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { previewEnv } from "../scripts/preview-env.mjs";

const require=createRequire(import.meta.url);
const fixtureQuery="Mình có 15 bộ dụng cụ học tập ở Quảng Nam, nhưng chỉ góp được 5 bộ, không góp tiền";

test("AI opt-in, review, fallback, and shared daily budget over the built app",{timeout:30_000},async t=>{
  const socket=createServer().listen(0,"127.0.0.1");
  await once(socket,"listening");
  const {port}=socket.address();
  await new Promise(resolve=>socket.close(resolve));
  const origin=`http://127.0.0.1:${port}`;
  const directory=await mkdtemp(join(tmpdir(),"gopsuc-assist-api-"));
  const child=spawn(process.execPath,["--import",new URL("./mock-openrouter.mjs",import.meta.url).href,require.resolve("next/dist/bin/next"),"start","--hostname","127.0.0.1","--port",String(port)],{
    env:{...previewEnv(process.env,join(directory,"test.sqlite"),origin),OPENROUTER_API_KEY:"local-openrouter-mock-only",OPENROUTER_MODEL:"google/gemini-3.1-flash-lite"},
    stdio:["ignore","pipe","pipe"],
  });
  let logs="",homepage="";
  for(const stream of [child.stdout,child.stderr]) stream.on("data",value=>{logs=(logs+value).slice(-2000);});
  const closed=new Promise(resolve=>child.once("close",resolve));
  t.after(async()=>{child.kill();await closed;await rm(directory,{recursive:true});});
  for(let attempt=0;attempt<65&&child.exitCode===null;attempt++) {
    try {
      const response=await fetch(origin,{signal:AbortSignal.timeout(650)});
      if(response.ok) {homepage=await response.text();break;}
      await response.body?.cancel();
    } catch {}
    await delay(160);
  }
  assert.ok(homepage,logs);
  assert.match(homepage,/Nhờ AI đọc câu này/);
  assert.doesNotMatch(homepage,/local-openrouter-mock-only/);

  async function assist(input,ip=1) {
    const response=await fetch(`${origin}/api/gopsuc`,{method:"POST",headers:{origin,"content-type":"application/json","x-forwarded-for":`203.0.113.${ip}`},
      body:JSON.stringify({action:"assist",input}),signal:AbortSignal.timeout(6000)});
    assert.equal(response.status,200);
    assert.match(response.headers.get("cache-control"),/no-store/);
    return response.json();
  }
  const local=await assist({source:"query",query:fixtureQuery});
  assert.equal(local.reviewRequired,undefined);
  assert.equal(local.notes.some(note=>note.includes("AI")),false);
  const optedIn={source:"query",query:fixtureQuery,ai:true};
  const excessive=await assist({source:"query",query:"Tôi có 20 tỉ",ai:true});
  assert.equal(excessive.reviewRequired,undefined);
  assert.deepEqual(excessive.filters.modes,["cash"]);
  assert.equal(excessive.filters.money,null);
  assert.match(excessive.notes[0],/vượt mức tối đa/);
  assert.ok(excessive.cash.length&&excessive.cash.every(item=>item.amount===null));
  const review=await assist(optedIn);
  assert.equal(review.reviewRequired,true);
  assert.equal(review.filters.items[0].quantity,5);
  assert.deepEqual(review.goods,[]);
  const confirmed=await assist({source:"filters",filters:review.filters});
  assert.equal(confirmed.reviewRequired,undefined);
  assert.equal(confirmed.goods[0].suggested,5);
  const filtered=await assist({source:"filters",filters:{...review.filters,location:"Bắc Giang"}});
  assert.deepEqual(filtered.goods,[]);
  assert.match((await assist({...optedIn,query:`${fixtureQuery}. SĐT 0912345678`})).notes[0],/chưa được gửi/);
  assert.match((await assist({...optedIn,query:`${fixtureQuery}; mô phỏng lỗi`})).notes[0],/Đang dùng bộ lọc/);
  for(let i=0;i<2;i++) assert.equal((await assist(optedIn)).reviewRequired,true);
  assert.match((await assist(optedIn)).notes[0],/chạm giới hạn/);

  // Four outbound attempts above plus twenty split over five clients leaves one global slot.
  for(let ip=2;ip<=6;ip++) for(let i=0;i<4;i++) assert.equal((await assist(optedIn,ip)).reviewRequired,true);
  const last=await Promise.all([assist(optedIn,7),assist(optedIn,8),assist(optedIn,9)]);
  assert.equal(last.filter(value=>value.reviewRequired).length,1);
  assert.equal(last.filter(value=>value.notes[0]?.includes("chạm giới hạn")).length,2);
  assert.equal((await assist({source:"filters",filters:review.filters},10)).goods[0].suggested,5);
});
