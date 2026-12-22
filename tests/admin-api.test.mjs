import {DatabaseSync as TestDB} from "node:sqlite";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rmdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import sharp from "sharp";
import { demoPasswords, previewEnv } from "../scripts/preview-env.mjs";

const require = createRequire(import.meta.url);

async function localPort() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
  return port;
}

test("lưu quản trị, tra cứu và quyền thao tác riêng qua HTTP", { timeout: 30_000 }, async (t) => {
  const port = await localPort();
  const origin = `http://127.0.0.1:${port}`;
  const directory = await mkdtemp(join(tmpdir(), "gopsuc-api-"));
  const database = join(directory, "test.sqlite");
  const foreignEnv = {
    ...process.env,
    DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/never-connect",
    VERCEL: "1",
    DATABASE_FILE: join(directory, "not-the-test.sqlite"),
    SITE_URL: "https://example.invalid",
    ADMIN_PASSWORD: "external-admin-test-only",
    ORGANIZER_PASSWORD: "external-organizer-test-only",
    OPENROUTER_API_KEY: "external-router-test-only",
  };
  const secret=randomBytes(32).toString("hex");
  const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: {...previewEnv(foreignEnv, database, origin),SEPAY_TEST_ACCOUNT:"sandbox",SEPAY_TEST_SECRET:secret},
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", part => { log = (log + part).slice(-4000); });
  const closed = new Promise(resolve => child.once("close", resolve));
  child.on("error", error => { log += error.message; });
  t.after(async () => {
    child.kill();
    await closed;
    for (const path of [database, database + "-wal", database + "-shm", database + "-journal"]) await rm(path, { force: true });
    await rmdir(directory);
  });

  let ready = false;
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    try {
      const response = await fetch(origin + "/tra-cuu", { signal: AbortSignal.timeout(400) });
      await response.body?.cancel();
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(150);
  }
  assert.ok(ready, `Không khởi động được bản build để kiểm thử. Chạy npm run build trước.\n${log}`);

  const newKey=()=>randomBytes(32).toString("hex");
  async function post(data, cookie, key, ip) {
    return fetch(origin + "/api/gopsuc", {
      method: "POST",
      headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}), ...(key ? {"Idempotency-Key":key}:{}), ...(ip?{"x-forwarded-for":ip}:{}) },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(5000),
    });
  }
  await t.test("SePay Test Mode HTTP",async()=>{
    const result=await post({action:"contribute",kind:"cash",amount:50000,anonymous:true,slug:"lop-hoc-sau-mua",sepay:true},null,newKey());
    assert.equal(result.status,201);
    const {memo,gift,actionToken}=await result.json();
    assert.equal(actionToken,null);
    assert.match(memo,/^SEVQR GS[A-F0-9]{16}$/);
    const body=JSON.stringify({id:1,transferAmount:50000,transferType:"in",accountNumber:"sandbox",content:memo});
    const time=String(Math.floor(Date.now()/1000));
    const signature="sha256="+createHmac("sha256",secret).update(time+"."+body).digest("hex");
    const send=sig=>fetch(origin+"/api/sepay/test",{method:"POST",body,headers:{"Content-Type":"application/json","X-SePay-Timestamp":time,"X-SePay-Signature":sig}});
    assert.equal((await send("invalid")).status,401);
    for(let i=0;i<2;i++)assert.deepEqual(await (await send(signature)).json(),{success:true});
    assert.equal((await (await post({action:"lookup",code:gift.code})).json()).gift.status,"confirmed");
  });
  async function login(role) {
    const response = await post({ action: "login", role, password: demoPasswords[role] });
    assert.equal(response.status, 200);
    const session = response.headers.get("set-cookie");
    assert.match(session ?? "", /HttpOnly/i);
    return session.split(";")[0];
  }

  assert.equal((await post({action:"login", role:"admin", password:foreignEnv.ADMIN_PASSWORD})).status, 401);
  const organizer = await login("organizer");
  const admin = await login("admin");
  const slug = "kiem-thu-luu-quan-tri";
  const title = "Chiến dịch kiểm thử lưu quản trị";
  const draft = { action: "create", pin:"16.45,107.6", slug, title, description: "Dữ liệu kiểm thử riêng.", category: "Giáo dục", location: "Huế", cover: "school", goal: 100_000 };
  assert.equal((await post(draft)).status, 401);
  assert.equal((await post(draft, organizer)).status, 200);
  const adminOnly={...draft,slug:"noi-bo-cua-quan-tri",title:"Bản nháp chỉ quản trị viên xem"};
  assert.equal((await post(adminOnly,admin)).status,200);
  assert.equal((await post({action:"setPin",slug,pin:"91,180"},organizer)).status,400);
  assert.notEqual((await post({action:"setPin",slug:adminOnly.slug,pin:"16,108"},organizer)).status,200);
  assert.equal((await post({action:"setPin",slug,pin:"16.46,107.61"},organizer)).status,200);
  const calendarBase=`${origin}/api/gopsuc/volunteer-calendar`;
  const privateStart=new Date(Date.now()+31*3_600_000).toISOString().slice(0,16);
  assert.equal((await post({action:"addShift",slug:adminOnly.slug,title:"Ca chưa công bố",location:"Điểm nội bộ",startLocal:privateStart,capacity:5},admin)).status,200);
  assert.equal((await fetch(`${calendarBase}/${adminOnly.slug}/2`)).status,404);
  const panel=async (url,cookie)=>{
    const response=await fetch(`${origin}/quan-tri${url}`,{headers:cookie?{cookie}:{}});
    assert.equal(response.status,200,`Trang quản trị không mở được: ${url}\n${log}`);
    return await response.text();
  };
  assert.doesNotMatch(await panel("",null),/id="ban-dieu-phoi"/);
  const orgBoard=await panel("",organizer);
  assert.match(orgBoard,/id="ban-dieu-phoi"/);
  assert.match(orgBoard,/muc=overview(?:&amp;[^#]+)?#duyet/);
  assert.ok(!orgBoard.includes(adminOnly.title));
  assert.ok((await panel("",admin)).includes(adminOnly.title));
  const path = `${origin}/chien-dich/${slug}`;
  assert.equal((await fetch(path)).status, 404);

  const denied = await post({ action: "publish", slug }, organizer);
  assert.equal(denied.status, 409);
  assert.match((await denied.json()).error, /quyền quản trị/);

  assert.equal((await post({ action: "publish", slug }, admin)).status, 200);
  const campaign = await fetch(path);
  assert.equal(campaign.status, 200);
  assert.ok((await campaign.text()).includes(title));

  const updateTitles = ["Chuẩn bị điểm nhận", "Kiểm đếm 6 bộ", "Công bố ngày bàn giao"];
  for (const title of updateTitles) {
    assert.equal((await post({action:"update",slug,title,body:"Nhật ký thử nghiệm",image:""}, organizer)).status, 200);
  }
  assert.equal((await post({action:"need",slug,name:"Dụng cụ kiểm thử",unit:"bộ",target:10,handoff:"Điểm nhận thử",topic:"learning"}, organizer)).status, 200);
  const {goods} = await (await post({action:"match",query:"Mình có 8 bộ dụng cụ học tập"})).json();
  const need = goods.find(item => item.slug === slug);
  assert.ok(need);
  const goodsData={action:"contribute",slug,kind:"goods",amount:8,needId:need.id,anonymous:true};
  const goodsKey=newKey();
  const booking = await post(goodsData,null,goodsKey);
  assert.equal(booking.status, 201);
  const {gift:pledge} = await booking.json();
  assert.equal((await (await post(goodsData,null,goodsKey)).json()).gift.code,pledge.code);
  const startsLocal=new Date(Date.now()+19*3_600_000).toISOString().slice(0,16); // 12 hours ahead in Viet Nam.
  assert.equal((await post({action:"addShift",slug,title:"Ca tập trung sớm",location:"Điểm nhận thử",startLocal:startsLocal,capacity:5},organizer)).status,200);
  const operations=await panel("",organizer);
  assert.match(operations,/muc=handoff#ban-giao/);
  assert.match(operations,/muc=volunteer#ca-\d+/);
  assert.match(operations,/Ca tập trung sớm/);
  const basicLookup = await (await post({action:"lookup",code:pledge.code})).json();
  assert.equal(basicLookup.gift.status, "pending");
  assert.ok(!("impact" in basicLookup));
  const handoffQuery={action:"handoffLookup",slug,code:pledge.code};
  assert.equal((await post(handoffQuery)).status,401);
  assert.equal((await post({...handoffQuery,code:pledge.code.slice(0,8)},organizer)).status,400);
  assert.equal((await post({...handoffQuery,slug:"lop-hoc-sau-mua"},organizer)).status,404);
  assert.match(await panel(`?chien=${slug}&muc=handoff`,organizer),/Mã tra cứu phiếu hiện vật/);
  const handoffResponse=await post(handoffQuery,organizer);
  assert.equal(handoffResponse.status,200);
  assert.equal(handoffResponse.headers.get("cache-control"),"no-store");
  const {handoff}=await handoffResponse.json();
  assert.deepEqual(handoff,{code:pledge.code,slug,amount:8,status:"pending",actual:null,needName:"Dụng cụ kiểm thử",unit:"bộ",handoff:"Điểm nhận thử",
    handoff_revision:0,point_name:null,point_address:null,point_hours:null,point_map:null,point_revision:null});
  assert.equal((await post({action:"publish",slug:adminOnly.slug},admin)).status,200);
  assert.equal((await post({action:"need",slug:adminOnly.slug,name:"Chăn trong ca kiểm thử",unit:"chiếc",target:10,handoff:"Điểm nhận thử",topic:"blankets"},admin)).status,200);
  const adminGoods=(await (await post({action:"match",query:"Mình có 2 chiếc chăn bông"})).json()).goods.find(item=>item.slug===adminOnly.slug);
  assert.ok(adminGoods);
  const adminGift=(await (await post({action:"contribute",slug:adminOnly.slug,kind:"goods",amount:2,needId:adminGoods.id,anonymous:true})).json()).gift;
  const adminLookup={action:"handoffLookup",slug:adminOnly.slug,code:adminGift.code};
  assert.equal((await post(adminLookup,organizer)).status,404);
  assert.equal((await post(adminLookup,admin)).status,200);
  assert.equal((await post({action:"close",slug:adminOnly.slug},admin)).status,200);
  assert.equal((await post({action:"receive",slug,code:pledge.code,actual:6}, organizer)).status, 200);
  assert.equal((await post({action:"receive",slug,code:pledge.code,actual:6}, organizer)).status, 409);
  assert.deepEqual((await (await post(handoffQuery,organizer)).json()).handoff,{...handoff,actual:6,status:"confirmed"});
  const lookup = await post({action:"lookup",code:pledge.code,withImpact:true});
  assert.equal(lookup.status, 200);
  assert.equal(lookup.headers.get("cache-control"), "no-store");
  const {gift,impact} = await lookup.json();
  assert.equal(gift.amount, 8);
  assert.equal(gift.actual, 6);
  const draftView=await panel(`?chien=${slug}&muc=journal`,organizer);
  assert.match(draftView,/Soạn nháp từ số liệu/);
  assert.match(draftView,/đã nhận 6 bộ, đang hẹn giao 0 bộ/);
  assert.deepEqual(Object.keys(impact).sort(), ["goal","received","slug","spent","status","title","updates"]);
  assert.deepEqual(impact.updates.map(post=>post.title), updateTitles.slice(1).reverse());
  assert.ok(!JSON.stringify(impact).includes(pledge.code));
  const {goods:available} = await (await post({action:"match",query:"Mình có 8 bộ dụng cụ học tập"})).json();
  assert.equal(available.find(item => item.slug === slug)?.available, 4);
  const goodsRace = await Promise.all(Array.from({length:5},()=>post({action:"contribute",slug,kind:"goods",amount:1,needId:need.id,anonymous:true})));
  assert.deepEqual(goodsRace.map(item=>item.status).sort(),[201,201,201,201,409]);
  const [firstQueued,...otherQueued]=goodsRace.sort((a,b)=>a.status-b.status);
  const queued=(await firstQueued.json()).gift;
  await Promise.all(otherQueued.map(item=>item.body?.cancel()));
  assert.equal((await post({action:"cancel",slug,code:queued.code},organizer)).status,200);
  const cancelledHandoff=(await (await post({...handoffQuery,code:queued.code},organizer)).json()).handoff;
  assert.equal(cancelledHandoff.status,"cancelled");
  assert.equal(cancelledHandoff.actual,null);
  // The freed unit can be reserved again; the later assistant test expects this need to be full.
  assert.equal((await post({...goodsData,amount:1})).status,201);

  const overBudget = await post({ action: "expense", slug, title: "Vượt ngân sách", amount: 1, evidence: "Chứng từ mô phỏng" }, admin);
  assert.equal(overBudget.status, 409);
  assert.match((await overBudget.json()).error, /vượt quá số dư/);

  const cashData={action:"contribute",slug,kind:"cash",amount:20_000,anonymous:true};
  const cashKey=newKey();
  assert.equal((await post(cashData,null,"non-random-format")).status,400);
  const cashRequests=await Promise.all([post(cashData,null,cashKey),post(cashData,null,cashKey)]);
  assert.deepEqual(cashRequests.map(result=>result.status),[201,201]);
  const [cashResponse,replay]=await Promise.all(cashRequests.map(result=>result.json()));
  const {gift:cash,actionToken:cashToken,qr}=cashResponse;
  assert.equal((await post({...handoffQuery,code:cash.code},organizer)).status,404);
  assert.equal(replay.gift.code,cash.code);
  assert.equal(replay.actionToken,cashToken);
  assert.equal(replay.qr,qr);
  assert.equal((await post({...cashData,amount:21_000},null,cashKey)).status,409);
  assert.match(qr,/^data:image\/png;base64,/);
  assert.match(cashToken,/^[a-f0-9]{64}$/);
  const cashLookup=(await (await post({action:"lookup",code:cash.code})).json());
  assert.equal(cashLookup.gift.status,"pending");
  assert.ok(!JSON.stringify(cashLookup).includes(cashToken));
  assert.ok(!("action_hash" in cashLookup.gift));
  assert.equal((await post({action:"confirm",code:cash.code})).status,403);
  assert.equal((await post({action:"confirm",code:cash.code,actionToken:cashToken})).status,200);
  const repeatConfirm=await (await post({action:"confirm",code:cash.code,actionToken:cashToken})).json();
  assert.equal(repeatConfirm.duplicate,true);
  assert.equal(repeatConfirm.receipt.status,"confirmed");

  const picture=await sharp({create:{width:400,height:600,channels:3,background:"white"}}).withMetadata().jpeg().toBuffer();
  const submitProof=(cookie,consent,proof=picture,amount="6000",key)=>{
    const form=new FormData();
    for(const [key,value] of Object.entries({action:"expense",slug,title:"Chứng từ chi thử",amount,evidence:"Chỉ là chứng từ mô phỏng."})) form.set(key,value);
    if(consent) form.set("publishPhoto","yes");
    form.set("photo",new Blob([proof],{type:"image/jpeg"}),"demo.jpg");
    return fetch(`${origin}/api/gopsuc`,{method:"POST",headers:{origin,cookie,...(key?{"Idempotency-Key":key}:{})},body:form});
  };
  assert.equal((await submitProof(organizer,true)).status,403);
  assert.equal((await submitProof(admin,false)).status,400);
  assert.equal((await submitProof(admin,true,Buffer.from("not an image"))).status,400);
  assert.equal((await submitProof(admin,true,picture,"30000")).status,409);
  assert.doesNotMatch(await (await fetch(path)).text(),/Chứng từ chi thử/);
  const expenseKey=newKey();
  assert.equal((await submitProof(admin,true,picture,"6000",expenseKey)).status,201);
  assert.equal((await submitProof(admin,true,picture,"6000",expenseKey)).status,201);
  assert.equal((await submitProof(admin,true,picture,"7000",expenseKey)).status,409);
  assert.equal((await submitProof(organizer,true,picture,"6000",expenseKey)).status,403);
  const spend=await (await post({action:"lookup",code:cash.code,withImpact:true})).json();
  assert.equal(spend.impact.spent,6000);
  const ledger=await (await fetch(path)).text();
  const imagePath=ledger.match(new RegExp(`/api/gopsuc/expense-photos/${slug}/(\\d+)`));
  assert.ok(imagePath);
  const proof=await fetch(origin+imagePath[0]);
  assert.equal(proof.status,200);
  assert.equal(proof.headers.get("content-type"),"image/webp");
  assert.equal(proof.headers.get("cache-control"),"no-store");
  const published=Buffer.from(await proof.arrayBuffer());
  assert.ok(ledger.includes(createHash("sha256").update(published).digest("hex")));
  assert.equal((await sharp(published).metadata()).exif,undefined);
  assert.equal((await fetch(`${origin}/api/gopsuc/expense-photos/lop-hoc-sau-mua/${imagePath[1]}`)).status,404);
  const hide={action:"hideExpensePhoto",slug,expenseId:Number(imagePath[1])};
  assert.equal((await post(hide,organizer)).status,409);
  assert.equal((await post(hide,admin)).status,200);
  assert.equal((await fetch(origin+imagePath[0])).status,404);
  const retained=await (await fetch(path)).text();
  assert.match(retained,/Chứng từ chi thử/);
  assert.ok(!retained.includes(imagePath[0]));

  const shiftId = 1; // The first shift belongs to the seeded campaign in a fresh test database.
  const shiftData={action:"bookVolunteer",slug:"lop-hoc-sau-mua",shiftId};
  const shiftKey=newKey();
  const first = await post(shiftData,null,shiftKey);
  assert.equal(first.status,201);
  const {booking:volunteer,actionToken:volunteerToken}=await first.json();
  const retryShift=await (await post(shiftData,null,shiftKey)).json();
  assert.equal(retryShift.booking.code,volunteer.code);
  assert.equal(retryShift.actionToken,volunteerToken);
  assert.equal(volunteer.shiftId,shiftId);
  const calendar=await fetch(`${calendarBase}/${volunteer.slug}/${volunteer.shiftId}`);
  assert.equal(calendar.status,200);
  assert.match(calendar.headers.get("content-type"),/text\/calendar/);
  assert.match(calendar.headers.get("content-disposition"),/gop-suc-ca-1\.ics/);
  assert.equal(calendar.headers.get("cache-control"),"no-store");
  const calendarText=await calendar.text();
  assert.match(calendarText,/DTSTART:\d{8}T\d{6}Z/);
  assert.ok(!calendarText.includes(volunteer.code)&&!calendarText.includes(volunteerToken));
  assert.equal((await fetch(`${calendarBase}/bep-am-cuoi-tuan/${volunteer.shiftId}`)).status,404);
  assert.equal((await post({action:"cancelVolunteer",code:volunteer.code})).status,403);
  assert.equal((await post({action:"cancelVolunteer",code:volunteer.code,actionToken:cashToken})).status,403);
  const volunteerLookup=await (await post({action:"lookup",code:volunteer.code,withImpact:true})).json();
  assert.equal(volunteerLookup.booking.status,"booked");
  assert.ok(!("action_hash" in volunteerLookup.booking));
  assert.ok(!JSON.stringify(volunteerLookup).includes(volunteerToken));
  const assist=await post({action:"assist",input:{source:"query",query:"Mình có 15 bộ dụng cụ học tập ở Quảng Nam, muốn phụ đóng gói hoặc góp 200k"}});
  assert.equal(assist.status,200);
  const live=await assist.json();
  const unconfigured=await (await post({action:"assist",input:{source:"query",query:"Mình có 15 bộ dụng cụ học tập ở Quảng Nam, muốn phụ đóng gói hoặc góp 200k",ai:true}})).json();
  assert.match(unconfigured.notes[0],/chưa bật/);
  assert.equal(unconfigured.reviewRequired,undefined);
  assert.deepEqual(unconfigured.filters,live.filters);
  assert.deepEqual(live.filters.modes,["goods","volunteer","cash"]);
  assert.equal(live.goods[0].suggested,15);
  assert.equal(live.volunteer[0].available,7);
  assert.equal(live.cash[0].amount,200_000);
  const refined=await post({action:"assist",input:{source:"filters",filters:{...live.filters,location:"Huế"}}});
  assert.equal(refined.status,200);
  const edited=await refined.json();
  assert.deepEqual(edited.goods,[]);
  assert.deepEqual(edited.volunteer,[]);
  assert.ok(edited.cash.length>0&&edited.cash.every(item=>item.campaign.location==="Huế"));
  assert.deepEqual(edited.gaps.map(gap=>gap.alternatives.map(option=>option.change)),[["area"],["area","role"]]);
  const widened=await (await post({action:"assist",input:{source:"filters",filters:{...edited.filters,modes:["goods"],location:""}}})).json();
  assert.equal(widened.goods[0].suggested,15);
  assert.deepEqual(widened.cash,[]);
  assert.deepEqual(widened.volunteer,[]);
  const wrongUnit=await (await post({action:"assist",input:{source:"query",query:"Mình có 10 quyển vở học sinh ở Quảng Nam"}})).json();
  assert.deepEqual(wrongUnit.goods,[]);
  assert.equal(wrongUnit.gaps[0].reason,"unit");
  assert.deepEqual(wrongUnit.gaps[0].alternatives,[]);
  const volunteerRace=await Promise.all(Array.from({length:8},()=>post(shiftData)));
  assert.deepEqual(volunteerRace.map(item=>item.status).sort(),[201,201,201,201,201,201,201,409]);
  await Promise.all(volunteerRace.map(item=>item.body?.cancel()));
  const noSeats=await (await post({action:"assist",input:{source:"filters",filters:live.filters}})).json();
  assert.deepEqual(noSeats.volunteer,[]);
  assert.deepEqual(noSeats.gaps.find(gap=>gap.mode==="volunteer")?.alternatives,[]);
  const discoveryPage=origin+"/?cach=tinh-nguyen&vung=quang-nam";
  const agendaPage=origin+"/lich-tinh-nguyen?vung=quang-nam";
  const fullView=await fetch(discoveryPage);
  assert.equal(fullView.status,200);
  assert.equal((await fullView.text()).includes("class=\"card-content\""),false);
  const fullAgenda=await fetch(agendaPage);
  assert.equal(fullAgenda.status,200);
  assert.equal((await fullAgenda.text()).includes("Chưa có ca phù hợp"),true);
  const cancelled=await post({action:"cancelVolunteer",code:volunteer.code,actionToken:volunteerToken});
  assert.equal(cancelled.status,200);
  assert.equal((await cancelled.json()).booking.status,"cancelled");
  const seatReopened=await (await post({action:"assist",input:{source:"filters",filters:live.filters}})).json();
  assert.equal(seatReopened.volunteer[0].available,1);
  const reopenedView=await fetch(discoveryPage);
  assert.equal(reopenedView.status,200);
  assert.equal((await reopenedView.text()).includes("còn 1 chỗ"),true);
  const reopenedAgenda=await fetch(agendaPage);
  assert.equal(reopenedAgenda.status,200);
  const agendaHtml=await reopenedAgenda.text();
  assert.equal(agendaHtml.includes('aria-label="Chọn ca Đóng gói đồ dùng học tập"'),true);
  assert.equal(agendaHtml.includes("Ca chưa công bố"),false);

  assert.equal((await post({ action: "close", slug }, admin)).status, 200);
  const closedCampaign = await fetch(path);
  assert.match(await closedCampaign.text(), /Chiến dịch đã kết thúc/);
  assert.equal((await post({ action: "contribute", slug, amount: 50_000, kind: "cash", anonymous: true })).status, 409);
  const closedLookup = await (await post({action:"lookup",code:pledge.code,withImpact:true})).json();
  assert.equal(closedLookup.impact.status, "closed");

  await t.test("tài khoản cá nhân: đăng ký, sửa riêng hồ sơ, đổi mật khẩu và tách quyền quản trị",async(t)=>{
    const url=`${origin}/api/tai-khoan`;
    const account=(value,cookie,requestOrigin=origin)=>fetch(url,{method:"POST",headers:{origin:requestOrigin,"content-type":"application/json",...(cookie?{cookie}:{})},body:JSON.stringify(value),signal:AbortSignal.timeout(10_000)});
    const make={action:"register",username:"Ban_Gop_Suc",display_name:"Người góp A",password:"sample-password-2026"};
    const fields={action:"profile",display_name:"Hồ sơ đã đổi",area:"Huế",about:"Bản nháp chỉ mình xem"};
    assert.equal((await account(fields)).status,401);
    assert.equal((await account(make,undefined,"https://other.invalid")).status,403);
    const first=await account(make);assert.equal(first.status,201);
    assert.match(first.headers.get("cache-control"),/no-store/);
    const set=first.headers.get("set-cookie");
    const cookie=set.split(";")[0];assert.match(set,/HttpOnly/i);assert.match(set,/SameSite=Strict/i);
    assert.doesNotMatch(await first.text(),/password|token_hash|sample-password|giới thiệu/i);
    assert.equal((await account({...make,username:"ban_gop_suc"})).status,409);
    const second=await account({...make,username:"ban_gop_khac",display_name:"Người góp B"});assert.equal(second.status,201);
    const secondCookie=second.headers.get("set-cookie").split(";")[0];
    assert.equal((await post({action:"addShift",slug,title:"Không có quyền",location:"Nội bộ",capacity:1,startLocal:"2099-01-01T08:00"},cookie)).status,401);
    assert.equal((await account(fields,organizer)).status,401);
    assert.equal((await account({...fields,username:"ban_gop_khac"},cookie)).status,400);
    const edit=await account(fields,cookie);assert.equal(edit.status,200);
    assert.deepEqual((await edit.json()).profile,{username:"ban_gop_suc",display_name:fields.display_name,area:fields.area,about:fields.about});
    const read=async session=>{
      const response=await fetch(`${origin}/tai-khoan`,{headers:session?{cookie:session}:{}});
      assert.equal(response.status,200,log);assert.match(response.headers.get("cache-control"),/no-store/);
      return response.text();
    };
    assert.match(await read(cookie),/Hồ sơ đã đổi/);assert.doesNotMatch(await read(secondCookie),/Hồ sơ đã đổi/);assert.doesNotMatch(await read(),/Hồ sơ đã đổi/);
    const mark={action:"bookmark",slug:"lop-hoc-sau-mua",save:true};
    assert.equal((await account(mark)).status,401);
    assert.equal((await account(mark,cookie)).status,200);
    assert.equal((await account(mark,cookie)).status,200);
    assert.match(await read(cookie),/Bỏ lưu Góp lại lớp học/);
    assert.doesNotMatch(await read(secondCookie),/Bỏ lưu Góp lại lớp học/);
    const giftData={action:"contribute",kind:"cash",slug:mark.slug,amount:20000,anonymous:true,savePrivate:true};
    const {gift}=await (await post(giftData,cookie,newKey())).json();
    assert.ok((await read(cookie)).includes(gift.code));
    assert.ok(!(await read(secondCookie)).includes(gift.code));
    assert.ok(!(await read()).includes(gift.code));
    const mine=await post({action:"contribute",kind:"goods",slug:mark.slug,needId:1,amount:3,anonymous:true,savePrivate:true,pointRevision:1},cookie,newKey());
    assert.equal(mine.status,201);
    const mineCode=(await mine.json()).gift.code;
    assert.equal((await post({action:"receive",slug:mark.slug,code:mineCode,actual:2},organizer)).status,200);
    assert.match(await read(cookie),/2 bộ \(hẹn 3\)/);
    assert.ok(!(await read(secondCookie)).includes(mineCode));
    const skipped=await (await post({...giftData,savePrivate:false},cookie,newKey())).json();
    assert.ok(!(await read(cookie)).includes(skipped.gift.code));
    assert.equal((await account({...mark,save:false},cookie)).status,200);
    assert.doesNotMatch(await read(cookie),/Bỏ lưu Góp lại lớp học/);
    const login={action:"login",username:make.username,password:make.password};
    await t.test("Xác minh trước khi công bố, phân quyền, hỏi đáp và theo dõi",async()=>{
      const db=new TestDB(database);
      try{
        const hub=async(data,who=cookie,status=200)=>{
          const res=await fetch(origin+"/api/cong-dong",{method:"POST",headers:{origin,cookie:who,"content-type":"application/json"},body:JSON.stringify(data)});
          const result=await res.json();
          assert.equal(res.status,status,data.action+" "+JSON.stringify(result));
          return result;
        };
        await hub({action:"creator",label:"Nhóm thử",bio:"Giúp trẻ đến trường",proof:"minh chứng nội bộ"});
        const key=db.prepare("select id from creators").get().id;
        const proposal={action:"propose",title:"Sách cho em",location:"Huế",category:"Giáo dục",goal:5000000,cover:"school",description:"Tặng sách giáo khoa cho học sinh miền núi."};
        await hub(proposal);
        const slug=db.prepare("select slug from proposals").get().slug;
        const approve={action:"review",kind:"proposal",key:slug,approve:true,note:""};
        await hub(approve,cookie,403);
        await hub(approve,admin,409);
        assert.ok(!db.prepare("select slug from campaigns where slug=?").get(slug));
        await hub({...approve,kind:"creator",key},admin);
        await hub({...approve,approve:false,note:"Bổ sung điểm nhận"},admin);
        const revision={...proposal,revision:slug,pin:"16.45,107.59"};
        const studio=await fetch(origin+"/tao-chien-dich",{headers:{cookie}});
        assert.match(await studio.text(),/Sửa và gửi lại/);
        await hub(revision,secondCookie,409);
        await hub(revision);
        await hub(revision,cookie,409);
        await hub(approve,admin);
        assert.equal(db.prepare("select pin from campaigns where slug=?").get(slug).pin,revision.pin);
        await hub(approve,admin,409);
        await hub({action:"follow",slug,enable:true},secondCookie);
        const news={action:"news",slug,title:"Đã chuyển sách",body:"Sách đã đến trường."};
        await hub(news,secondCookie,409);
        await hub(news);
        assert.match(await read(secondCookie),/Đã chuyển sách/);
        await hub({action:"read"},secondCookie);
        await hub({action:"comment",slug,body:"Ngày nào?"},secondCookie);
        const id=db.prepare("select id from discussion").get().id;
        await hub({action:"comment",slug,body:"Thứ hai nhé",parent:id});
        const page=()=>fetch(origin+"/chien-dich/"+slug).then(r=>r.text());
        assert.match(await page(),/Thứ hai nhé/);
        await hub({action:"hide",id},admin);
        assert.doesNotMatch(await page(),/Thứ hai nhé/);
        await hub({action:"audit",slug},cookie,403);
        await hub({action:"audit",slug},admin);
        const reset=await account({action:"makeRecovery",password:make.password},secondCookie);
        const recovery=(await reset.json()).recovery;
        const request={action:"recover",recovery,password:"replacement-password-2026",username:"ban_gop_khac"};
        assert.equal((await account(request)).status,200);
        assert.equal((await account(fields,secondCookie)).status,401);
        assert.ok(!(await account(request)).ok);
      }finally{db.close()}
    });
    const another=await account(login);assert.equal(another.status,200);
    const anotherCookie=another.headers.get("set-cookie").split(";")[0];
    const change={action:"password",current:make.password,next:"updated-demo-password-2026"};
    assert.equal((await account({...change,current:"wrong-password-for-test"},cookie)).status,400);
    const changed=await account(change,cookie);assert.equal(changed.status,200);
    const newCookie=changed.headers.get("set-cookie").split(";")[0];assert.notEqual(newCookie,cookie);
    assert.equal((await account(fields,cookie)).status,401);assert.equal((await account(fields,anotherCookie)).status,401);
    assert.equal((await account(login)).status,401);assert.equal((await account({...login,password:change.next})).status,200);
    assert.equal((await account({action:"logout"},newCookie)).status,200);
    assert.equal((await account(fields,newCookie)).status,401);
  });

  await t.test("điểm nhận đổi, đợt bàn giao, điểm danh và liên kết công khai",async()=>{
    const ops="van-hanh-kiem-thu",base=`${origin}/chien-dich/${ops}`;
    assert.equal((await post({...draft,slug:ops,title:"Điểm nhận và bàn giao"},organizer)).status,200);
    assert.equal((await fetch(`${base}/ket-qua`)).status,404);
    assert.equal((await post({action:"publish",slug:ops},admin)).status,200);
    assert.equal((await post({action:"need",slug:ops,name:"Bộ vệ sinh kiểm thử",unit:"bộ",target:12,handoff:"Điểm cũ",topic:"cleaning"},organizer)).status,200);
    const matches=await (await post({action:"match",query:"bộ vệ sinh lớp học"})).json();
    const needId=matches.goods.find(item=>item.slug===ops).id;
    const point={action:"savePoint",slug:ops,needId,pointName:"Điểm A kiểm thử",address:"Địa chỉ công khai thử nghiệm",hours:"Thứ Hai 08:00–09:00",publishPoint:"yes",mapEnabled:"yes"};
    assert.equal((await post(point)).status,401);
    assert.equal((await post({...point,publishPoint:undefined},organizer)).status,400);
    assert.equal((await post({...point,slug:adminOnly.slug},organizer)).status,409);
    assert.equal((await post(point,organizer)).status,200);
    const shareUrl=`${base}?nhuCau=${needId}`;
    let html=await (await fetch(shareUrl)).text();
    assert.match(html,/Điểm A kiểm thử/);assert.match(html,/Mở Google Maps/);
    assert.match(html,new RegExp(`id="mon-${needId}"`));assert.match(html,/Chia sẻ nhu cầu/);
    assert.match(html,/property="og:title" content="Bộ vệ sinh kiểm thử/);
    const pledge={action:"contribute",slug:ops,kind:"goods",amount:7,needId,pointRevision:1,anonymous:true};
    const firstPoint=await post(pledge);assert.equal(firstPoint.status,201);
    const {gift}=await firstPoint.json();
    assert.equal(gift.handoff_revision,1);assert.equal(gift.point_revision,1);
    assert.equal((await post(point,organizer)).status,200);
    assert.equal((await post({...point,pointName:"Điểm B kiểm thử",hours:"Thứ Ba 14:00–15:00",mapEnabled:undefined},organizer)).status,200);
    const later=(await (await post({action:"lookup",code:gift.code})).json()).gift;
    assert.equal(later.handoff_revision,1);assert.equal(later.point_revision,2);assert.equal(later.point_name,"Điểm B kiểm thử");
    assert.equal((await post({...pledge,amount:2})).status,409);
    assert.equal((await post({...pledge,amount:5,pointRevision:2})).status,201);
    html=await (await fetch(shareUrl)).text();
    assert.match(html,/Đã đủ số lượng đăng ký/);assert.doesNotMatch(html,/Mở Google Maps|Chia sẻ nhu cầu/);
    const day=new Date(Date.now()+7*3_600_000).toISOString().slice(0,10);
    const delivery={action:"recordDelivery",slug:ops,needId,quantity:4,title:"Đợt bàn giao thử",day};
    assert.equal((await post(delivery,organizer)).status,409,"Đã hẹn không phải đã nhận");
    assert.equal((await post({action:"receive",slug:ops,code:gift.code,actual:5},organizer)).status,200);
    assert.equal((await post({...delivery,day:"9999-01-01"},organizer)).status,409);
    assert.equal((await post({...delivery,updateId:2_000_000},organizer)).status,409);
    const deliveryKey=newKey();
    assert.equal((await post(delivery,organizer,deliveryKey)).status,200);
    assert.equal((await post(delivery,organizer,deliveryKey)).status,200);
    assert.equal((await post({...delivery,quantity:2},organizer)).status,409);
    html=await (await fetch(`${base}/ket-qua`)).text();
    assert.match(html,/<dt>Đang hẹn<\/dt><dd>5<\/dd>/);
    assert.match(html,/<dt>Đã nhận<\/dt><dd>5<\/dd>/);
    assert.match(html,/<dt>Đã bàn giao<\/dt><dd>4<\/dd>/);
    assert.match(html,/Đợt bàn giao thử/);assert.doesNotMatch(html,new RegExp(gift.code));
    const soon=new Date(Date.now()+10*3_600_000).toISOString().slice(0,16),nowSlot=new Date(Date.now()+7*3_600_000+20*60_000).toISOString().slice(0,16);
    assert.equal((await post({action:"addShift",slug:ops,title:"Ca mở điểm danh",location:"Điểm công khai",startLocal:nowSlot,capacity:2},organizer)).status,200);
    assert.equal((await post({action:"addShift",slug:ops,title:"Ca chưa mở điểm danh",location:"Điểm công khai",startLocal:soon,capacity:2},organizer)).status,200);
    const shiftPage=await fetch(base);
    assert.equal(shiftPage.status,200,log);
    html=await shiftPage.text();
    const shiftIds=[...html.matchAll(/id="ca-(\d+)"/g)].map(value=>Number(value[1]));
    assert.equal(shiftIds.length,2,`Expected two future shifts: ${html.includes("Ca mở điểm danh")} · ${html.includes("Góp thời gian")}\n${log}`);
    const member=(await fetch(origin+"/api/tai-khoan",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({action:"register",username:"test_volunteer",password:"sample-password-2026",display_name:"Tình nguyện viên"})})).headers.get("set-cookie").split(";")[0];
    const book=async shiftId=>{const r=await post({action:"bookVolunteer",slug:ops,shiftId,savePrivate:true},member,undefined,"203.0.113.42");assert.equal(r.status,201);return r.json();};
    const current=await book(shiftIds[0]),future=await book(shiftIds[1]);
    const cert=async(cookie)=>fetch(origin+"/chung-nhan/"+current.booking.code,{headers:{cookie}}).then(r=>r.text());
    assert.doesNotMatch(await cert(member),/CHỨNG NHẬN TÌNH NGUYỆN/);
    const check={action:"checkInVolunteer",slug:ops,code:current.booking.code};
    assert.equal((await post(check)).status,401);
    assert.equal((await post({...check,slug},organizer)).status,409);
    assert.equal((await post({...check,code:future.booking.code},organizer)).status,409);
    assert.equal((await post({action:"cancelVolunteer",code:future.booking.code,actionToken:future.actionToken})).status,200);
    assert.equal((await post({...check,code:future.booking.code},organizer)).status,409);
    const attendance=await post(check,organizer);assert.equal(attendance.status,200);
    assert.match(await cert(member),/CHỨNG NHẬN TÌNH NGUYỆN/);
    assert.doesNotMatch(await cert(admin),/CHỨNG NHẬN TÌNH NGUYỆN/);
    const signed=await attendance.json();assert.ok(signed.booking.checked_in_at);assert.equal(signed.duplicate,false);
    assert.equal((await (await post(check,organizer)).json()).duplicate,true);
    assert.equal((await post({action:"cancelVolunteer",code:current.booking.code,actionToken:current.actionToken})).status,409);
    const lookup=await (await post({action:"lookup",code:current.booking.code})).json();
    assert.equal(lookup.booking.checked_in_at,signed.booking.checked_in_at);
    const shared=await (await fetch(`${base}?xemCa=${shiftIds[0]}`)).text();
    assert.match(shared,/Ca mở điểm danh/);assert.match(shared,/Chia sẻ ca/);assert.doesNotMatch(shared,new RegExp(current.booking.code));
    assert.match(await (await fetch(`${base}/ket-qua`)).text(),/<dt>Lượt đã điểm danh<\/dt><dd>1<\/dd>/);
    assert.equal((await post({action:"close",slug:ops},admin)).status,200);
    assert.match(await (await fetch(`${base}/ket-qua`)).text(),/Đợt bàn giao thử/);
    assert.match(await (await fetch(`${base}?xemCa=${shiftIds[0]}`)).text(),/Đã ngừng đăng ký/);
  });
});
