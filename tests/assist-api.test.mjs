import {generateKeyPair,exportJWK,SignJWT} from "jose";
import {demoPasswords as credentials} from "../scripts/preview-env.mjs";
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
  const {publicKey,privateKey}=await generateKeyPair("RS256");
  const audience="test-only.apps.googleusercontent.com";
  const child=spawn(process.execPath,["--import",new URL("./mock-openrouter.mjs",import.meta.url).href,require.resolve("next/dist/bin/next"),"start","--hostname","127.0.0.1","--port",String(port)],{
    env:{...previewEnv(process.env,join(directory,"test.sqlite"),origin),GOOGLE_CLIENT_ID:audience,TEST_PUBLIC_JWK:JSON.stringify({...await exportJWK(publicKey),kid:"local"}),GOPSUC_TRUST_PROXY:"1",OPENROUTER_API_KEY:"local-openrouter-mock-only",OPENROUTER_MODEL:"google/gemini-3.1-flash-lite"},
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
  assert.doesNotMatch(homepage,/Nhờ AI đọc câu này/);
  assert.match(homepage,/Mở trợ lý Góp Sức/);
  const advanced=await (await fetch(origin+"/tro-ly")).text();
  assert.doesNotMatch(advanced,/Nhờ AI đọc câu này/);
  assert.doesNotMatch(advanced,/Tìm bằng bộ lọc nâng cao/);
  assert.doesNotMatch(advanced,/local-openrouter-mock-only/);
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
  const chat=async(turns,useAi,ip=1)=>{
    const response=await fetch(`${origin}/api/tro-ly`,{method:"POST",headers:{origin,"content-type":"application/json","x-forwarded-for":`203.0.113.${ip}`},
      body:JSON.stringify({turns,useAi}),signal:AbortSignal.timeout(6500)});
    assert.equal(response.status,200);assert.match(response.headers.get("cache-control"),/no-store/);
    return response.json();
  };
  const chatPage=await (await fetch(`${origin}/tro-ly`)).text();
  assert.match(chatPage,/Trợ lý AI/);assert.doesNotMatch(chatPage,/local-openrouter-mock-only/);
  const earlier="Mình có 15 bộ dụng cụ học tập ở Quảng Nam";
  const chatTurns=[earlier,"Chỉ 5 bộ thôi"];
  const chatLocal=await chat(chatTurns,false);
  assert.equal(chatLocal.source,"local");assert.match(chatLocal.cards[0].href,/soLuong=5/);
  assert.equal((await chat([earlier,"Ở Huế thì sao?"],false)).cards.length,0);
  const chatGuide=await chat(["Tôi muốn tra cứu phiếu"],true);
  assert.equal(chatGuide.source,"local");assert.equal(chatGuide.cards[0].href,"/tra-cuu");
  const chatPrivate=await chat([earlier,"Có SĐT 0912345678"],true);
  assert.equal(chatPrivate.source,"local");assert.match(chatPrivate.notice,/không gửi/);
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
  const chatAi=await chat(chatTurns,true);
  assert.equal(chatAi.source,"ai");assert.equal(chatAi.text,"Bạn có thể góp 5 bộ.");assert.match(chatAi.cards[0].href,/soLuong=5/);
  assert.equal((await assist(optedIn)).reviewRequired,true);
  assert.equal((await assist(optedIn)).reviewRequired,true);
  assert.match((await assist(optedIn)).notes[0],/chạm giới hạn/);

  const send=(path,body,cookie="")=>fetch(origin+"/api/"+path,{method:"POST",headers:{origin,cookie,"content-type":"application/json","x-forwarded-for":"203.0.113.32"},body:JSON.stringify(body)});
  await t.test("Google: signed fixture, session, audience, nonce and replay",async()=>{
    const start=await send("google",{start:true});
    assert.equal(start.status,200);
    const {nonce}=await start.json();
    const cookie=start.headers.get("set-cookie").split(";")[0];
    const ticket=(aud,n)=>new SignJWT({nonce:n,name:"Thành viên Google"}).setProtectedHeader({alg:"RS256",kid:"local"}).setIssuer("https://accounts.google.com").setAudience(aud).setSubject("fixture-01").setIssuedAt().setExpirationTime("5m").sign(privateKey);
    for(const credential of [await ticket("unrelated",nonce),await ticket(audience,"different")]){
      assert.equal((await send("google",{credential},cookie)).status,401);
    }
    const credential=await ticket(audience,nonce);
    const login=await send("google",{credential},cookie);
    assert.equal(login.status,200);
    const session=login.headers.getSetCookie().find(s=>!s.startsWith("gs_google_nonce="));
    assert.match(session,/HttpOnly/i);
    const profile=await (await fetch(origin+"/tai-khoan",{headers:{cookie:session.split(";")[0]}})).text();
    assert.match(profile,/Thành viên Google/);
    assert.doesNotMatch(profile,/Đổi mật khẩu/);
    assert.equal((await send("google",{credential},cookie)).status,401);
  });
  const member=(await send("tai-khoan",{action:"register",username:"tester_ai",password:"sample-password-2026",display_name:"Thành viên"})).headers.get("set-cookie").split(";")[0];
  const staff=(await send("gopsuc",{action:"login",role:"admin",password:credentials.admin})).headers.get("set-cookie").split(";")[0];
  assert.equal((await (await send("cong-dong",{action:"draft",title:"Sách đến trường",category:"Giáo dục",location:"Huế",goal:1500000,notes:"Mua sách giáo khoa"},member)).json()).text,"Nội dung mẫu");
  assert.equal((await (await send("cong-dong",{action:"audit",slug:"lop-hoc-sau-mua"},staff)).json()).text,"Nội dung mẫu");
  const asked=await chat(["Quảng Nam còn nhận bao nhiêu bộ dụng cụ học tập?"],true,33);
  assert.equal(asked.source,"ai");
  assert.ok(asked.cards.length);
  assert.ok(asked.cards.every(c=>!c.href.includes("soLuong=")));
  // Six non-chat attempts above plus eighteen more leave one global slot.
  for(let ip=2;ip<=6;ip++) for(let i=0;i<(ip===6?2:4);i++) assert.equal((await assist(optedIn,ip)).reviewRequired,true);
  const last=await Promise.all([assist(optedIn,7),assist(optedIn,8),assist(optedIn,9)]);
  assert.equal(last.filter(value=>value.reviewRequired||value.source==="ai").length,1);
  assert.equal(last.filter(value=>value.notes?.[0]?.includes("chạm giới hạn")||value.notice?.includes("hết lượt")).length,2);
  for(let n=0;n<6;n++)assert.equal((await chat(chatTurns,true,8)).source,"ai");
  assert.equal((await assist({source:"filters",filters:review.filters},10)).goods[0].suggested,5);
});
