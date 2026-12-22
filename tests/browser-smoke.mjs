import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { writeFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Use a throwaway headless browser, never the user's profile or a signed-in tab.
const executable=process.env.GOPSUC_CHROME_PATH;
if(!executable||!process.argv[2]) throw Error("Set GOPSUC_CHROME_PATH and pass the demo URL.");
const origin=new URL(process.argv[2]).origin;
const local=new URL(origin).hostname==="127.0.0.1"||new URL(origin).hostname==="localhost";
const profile=await mkdtemp(join(tmpdir(),"gopsuc-browser-"));
const chrome=spawn(executable,["--headless=new","--remote-debugging-port=0",`--user-data-dir=${profile}`,"--no-first-run","--disable-background-networking","about:blank"],{windowsHide:true,stdio:"ignore"});
let closed=false;
const done=new Promise(resolve=>chrome.once("close",()=>{closed=true;resolve();}));
function until(fn,message) {
  return (async()=>{
    for(let i=0;i<110;i++){const value=await fn();if(value)return value;await delay(100);}
    throw Error(message);
  })();
}

let socket;
try {
  const port=await until(async()=>{
    if(closed) throw Error("The isolated Chrome process stopped.");
    return (await readFile(join(profile,"DevToolsActivePort"),"utf8").catch(()=>"")).split(/\r?\n/)[0];
  },"No DevTools port from Chrome.");
  const tabs=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket=new WebSocket(tabs.find(tab=>tab.type==="page").webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
  let counter=0;const pending=new Map();
  socket.addEventListener("message",event=>{
    const item=JSON.parse(event.data),handle=pending.get(item.id);
    if(handle) {pending.delete(item.id);if(item.error)handle.reject(new Error(item.error.message));else handle.resolve(item.result);}
  });
  function cdp(method,params={}) {
    return new Promise((resolve,reject)=>{const id=++counter;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  }
  async function evaluate(expression) {
    const result=await cdp("Runtime.evaluate",{expression,returnByValue:true});
    if(result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);
    return result.result.value;
  }
  async function open(path,selector) {
    const url=new URL(path,origin).href;
    await cdp("Page.navigate",{url});
    await until(()=>evaluate(`location.href===${JSON.stringify(url)}&&document.readyState==='complete'&&!!document.querySelector(${JSON.stringify(selector)})`).catch(()=>false),`Page did not render: ${path}`);
  }
  async function assertWidth(width) {
    const dimensions=await evaluate("({screen:window.innerWidth,view:document.documentElement.clientWidth,body:document.documentElement.scrollWidth})");
    assert.equal(dimensions.screen,width);
    assert.ok(dimensions.body<=dimensions.view+1,`Horizontal overflow at ${width}px: ${JSON.stringify(dimensions)}`);
  }
  function brightness(rgb) {
    const values=rgb.match(/\d+(?:\.\d+)?/g).slice(0,3).map(num=>Number(num)/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
    return .2126*values[0]+.7152*values[1]+.0722*values[2];
  }

  async function snapshot(name,width){
    if(!process.env.GOPSUC_SCREENSHOTS)return;
    await delay(500);
    const shot=await cdp("Page.captureScreenshot",{format:"png"});
    await writeFile(join(process.env.GOPSUC_SCREENSHOTS,name+"-"+width+".png"),Buffer.from(shot.data,"base64"));
  }
  let handoffCode;
  await cdp("Page.enable");
  for(const width of [360,768,1440]) {
    await cdp("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width===360});
    await open("/?kieu=ban-do",".campaign-pin");
    assert.ok(await evaluate("!!document.querySelector('link[rel=icon]')"));
    const count=await evaluate("document.querySelectorAll('.campaign-pin').length");
    assert.equal(count,await evaluate("document.querySelectorAll('.atlas-link').length"));
    await evaluate("document.querySelector('.pins-map').scrollIntoView({block:'center',behavior:'instant'})");
    await assertWidth(width);
    if(process.env.GOPSUC_SCREENSHOTS){
      await delay(2500);
      const shot=await cdp("Page.captureScreenshot",{format:"png"});
      await writeFile(join(process.env.GOPSUC_SCREENSHOTS,"map-"+width+".png"),Buffer.from(shot.data,"base64"));
    }
    for(let i=0;i<count;i++){
      await evaluate(`document.querySelectorAll('.campaign-pin')[${i}].click()`);
      await delay(350);
      await until(()=>evaluate(`(()=>{
        const pin=document.querySelectorAll('.campaign-pin')[${i}],card=document.querySelector('.pin-card');
        return card?.querySelector('img').naturalWidth>0 && card.querySelector('strong').textContent===pin.title &&
          card.querySelector('span').textContent.includes('Đã ủng hộ:') && card.querySelector('b').textContent.includes('Xem chi tiết') &&
          [...document.querySelectorAll('.atlas-link')].some(a=>a.href===card.href)
      })()`),"Missing popup "+i);
      if(i===0&&process.env.GOPSUC_SCREENSHOTS){
        const shot=await cdp("Page.captureScreenshot",{format:"png"});
        await writeFile(join(process.env.GOPSUC_SCREENSHOTS,"popup-"+width+".png"),Buffer.from(shot.data,"base64"));
      }
      await evaluate("document.querySelector('.leaflet-popup-close-button').click()");
      await delay(240);
    }
    console.log(width+"px: "+count+" pins checked");
    assert.equal(await evaluate(`document.querySelectorAll('.atlas-map iframe,.atlas-map a[href*="google.com/maps"]').length`),0);
    await until(()=>evaluate(`(()=>{const b=[...document.querySelectorAll('.atlas-tabs button')].find(b=>b.innerText.includes('Huế'));if(new URL(location.href).searchParams.get('vung')==='hue')return true;b?.click();return false})()`),"Region not selected");
    await until(()=>evaluate("(()=>{const pins=[...document.querySelectorAll('.campaign-pin')],links=[...document.querySelectorAll('.atlas-link')];return pins.length>0 && pins.length===links.length && links.every(a=>a.querySelector('small').textContent.includes('Huế') && pins.some(pin=>pin.title===a.querySelector('strong').textContent))})()"),"Regional results missing");
    await assertWidth(width);
    await open("/",".bubble");
    if(process.env.GOPSUC_CHECK_ART){
      const art=await evaluate("[...document.querySelectorAll('.scene')].map(i=>i.src)");
      assert.equal(art.length,6);assert.equal(new Set(art).size,6);
      assert.deepEqual(art,await evaluate("[...document.querySelectorAll('.card-photo img')].slice(0,6).map(i=>i.src)"));
      await until(()=>evaluate("[...document.querySelectorAll('.scene')].every(i=>i.complete&&i.naturalWidth)"),"Missing slide photo");
      console.log(width+"px: six distinct campaign covers, map and region controls verified");
    }
    if(process.env.GOPSUC_SCREENSHOTS){
      await until(()=>evaluate("document.fonts.status==='loaded' && [...document.querySelectorAll('.card img')].slice(0,3).every(i=>i.complete&&i.naturalWidth)"),"Images missing");
      await delay(650);
      const shot=await cdp("Page.captureScreenshot",{format:"png"});
      await writeFile(join(process.env.GOPSUC_SCREENSHOTS,"gopsuc-"+width+".png"),Buffer.from(shot.data,"base64"));
    }
    await assertWidth(width);
    assert.ok(await evaluate("document.querySelector('.launch').getBoundingClientRect().right<=innerWidth"));
    const firstSlide=await evaluate("document.querySelector('.feature').href");
    await until(()=>evaluate(`(()=>{const link=document.querySelector('.feature');if(link.href!==${JSON.stringify(firstSlide)})return true;document.querySelector('.reel button[aria-label="Chiến dịch sau"]').click();return false})()`),"Next slide failed");
    await evaluate("document.querySelector('.marks button').click()");
    await until(()=>evaluate(`document.querySelector('.feature').href===${JSON.stringify(firstSlide)}`),"Direct slide selection failed");
    if(width===360){
      await open("/?q=gao#chien-dich",".card");
      assert.ok(await evaluate("document.querySelector('.card').innerText.includes('Gạo')"));
      await open("/",".bubble");
    }
    if(width===360)assert.ok(await evaluate("document.querySelector('.menu a:last-child').getBoundingClientRect().right < document.querySelector('.bubble').getBoundingClientRect().left && document.querySelector('.bubble').getBoundingClientRect().top >= document.querySelector('.menu').getBoundingClientRect().top"));
    await until(()=>evaluate("document.querySelector('.bubble').click();!!document.querySelector('.dock[open] .chat-form')"),"Chat dock missing");
    await assertWidth(width);
    assert.ok(await evaluate("document.querySelector('.dock').scrollWidth<=document.querySelector('.dock').clientWidth+1"));
    if(!local&&process.env.GOPSUC_CHECK_GOOGLE==="1"){
      await evaluate("document.querySelector('.chat-mode button').click()");
      await until(()=>evaluate("document.querySelector('.chat-mode button')?.getAttribute('aria-pressed')==='true'"),"AI mode unavailable");
      await assertWidth(width);
    }
    if(width===360){
      await evaluate("document.querySelector('.dock textarea').focus()");
      await cdp("Input.insertText",{text:"Tìm chiến dịch"});
      await evaluate("document.querySelector('.dock .more-tools').click()");
      await until(()=>evaluate("document.querySelector('.chat-page textarea')?.value==='Tìm chiến dịch'"),"Chat draft lost when expanding");
      await evaluate("document.querySelector('.chat-options .button').click()");
    }else await evaluate("document.querySelector('.dock-title button').click()");
    if(!local&&process.env.GOPSUC_CHECK_GOOGLE==="1"){
      await open("/tai-khoan",".google-slot");
      await until(()=>evaluate("!!document.querySelector('.google-slot iframe')"),"Google button did not render");
      await assertWidth(width);
      console.log(width+"px: Google button and AI mode verified");
    }
    assert.ok(await evaluate("!document.querySelector('.dock[open]')"));
    await assertWidth(width);
    await open("/?vung=hue&xep=moi#chien-dich",".cards .card");
    await assertWidth(width);
    assert.ok(await evaluate("[...document.querySelectorAll('.card-place')].every(n=>n.textContent.includes('Huế'))"));
    await snapshot("results",width);
    await evaluate("document.querySelector('.filter-open').click()");
    await until(()=>evaluate("!!document.querySelector('.topics[open]')"),"Filter dialog missing");
    assert.ok(await evaluate("document.querySelector('.topics select[name=vung]').value==='hue'"));
    await evaluate("document.querySelector('.topics').close()");
    await open("/tra-cuu",".ticket-search");
    await assertWidth(width);
    await snapshot("lookup",width);
    await open("/lich-tinh-nguyen","main h1");
    await assertWidth(width);
    await snapshot("calendar",width);
    if(local&&width===360){
      const shift=await evaluate("document.querySelector('.agenda-item a.button')?.href");
      assert.ok(shift,"Missing local shift");
      await open(shift,".shift-sheet[open]");
      await evaluate("document.querySelector('.shift-sheet>.button').click()");
      await until(()=>evaluate("!!document.querySelector('.shift-sheet .private-receipt-link a')"),"Booking failed");
      await snapshot("booked",width);
      const privateLink=await evaluate("document.querySelector('.private-receipt-link a').href");
      const publicPath=privateLink.split("#")[0];
      await open(publicPath,".ticket");
      assert.equal(await evaluate("!!document.querySelector('.cancel-booking')"),false);
      await open("/tra-cuu",".ticket-search");
      await until(()=>evaluate(`(()=>{const input=document.querySelector('.ticket-search input'),d=new DataTransfer();d.setData("text/plain",${JSON.stringify(privateLink)});input.dispatchEvent(new ClipboardEvent("paste",{clipboardData:d,bubbles:true,cancelable:true}));return input.value.length===32})()`),"Pasted link rejected");
      await evaluate("document.querySelector('.ticket-search').requestSubmit()");
      await until(()=>evaluate("!!document.querySelector('.cancel-booking')"),"Cancellation not available");
      assert.ok(await evaluate("!location.hash&&!document.querySelector('.ticket-search input').value.includes('#')"));
      await evaluate("document.querySelector('.cancel-booking summary').click();document.querySelector('.cancel-booking button').click()");
      await until(()=>evaluate("document.querySelector('.ticket')?.innerText.includes('Đã hủy giữ chỗ')"),"Cancel failed");
      await open(publicPath,".ticket");
      assert.ok(await evaluate("document.querySelector('.ticket').innerText.includes('Đã hủy giữ chỗ')"));
      console.log("Booked, verified view-only link, cancelled via pasted private link");
      await open("/chien-dich/lop-hoc-sau-mua?mon=1&soLuong=3#gop",".give-sheet[open]");
      await evaluate("document.querySelector('.give-sheet form').requestSubmit()");
      await until(()=>evaluate("!!document.querySelector('.give-sheet .receipt-code-actions input')"),"Goods pledge failed");
      handoffCode=await evaluate("document.querySelector('.give-sheet .receipt-code-actions input').value");
      await snapshot("pledge",width);
    }
    await open("/tai-khoan","main h1");
    await assertWidth(width);
    await snapshot("signin",width);
    await open("/chien-dich/lop-hoc-sau-mua",".detail-summary");
    await assertWidth(width);
    await snapshot("detail",width);
    await until(()=>evaluate("(()=>{if(document.querySelector('.give-sheet[open]'))return true;document.querySelector('.give-actions button').click();return false})()"),"Give button failed");
    await evaluate("document.querySelectorAll('.give-sheet .quick button')[2].click()");
    await until(()=>evaluate("document.querySelector('.give-sheet input[type=number]').value==='100000'"),"Quick amount failed");
    assert.ok(await evaluate("document.querySelector('.giving-to').textContent===document.querySelector('.detail-summary h1').textContent"));
    await snapshot("give",width);
    if(local&&width===360){
      await evaluate("document.querySelector('.give-sheet form').requestSubmit()");
      await until(()=>evaluate("!!document.querySelector('.give-sheet .qr button')"),"Demo receipt missing");
      await evaluate("document.querySelector('.give-sheet .qr button').click()");
      await until(()=>evaluate("document.querySelector('.give-sheet .ticket')?.textContent.includes('Đã ghi nhận')"),"Confirmation missing");
      await until(()=>evaluate("!!document.querySelector('.give-sheet a[href^=\\\"/tra-cuu\\\"]')"),"Demo payment not confirmed");
      const receipt=await evaluate("document.querySelector('.give-sheet a[href^=\\\"/tra-cuu\\\"]').getAttribute('href')");
      await open(receipt.split("#")[0],".ticket");
      assert.ok(await evaluate("document.querySelector('.ticket').textContent.includes('Đã ghi nhận')"));
      console.log("Confirmed test contribution and reopened receipt");
    }
    await open("/tro-ly",".extra-help summary");
    await evaluate("document.querySelector('.extra-help summary').click()");
    await until(()=>evaluate("!!document.querySelector('.ai-examples button')"),"Advanced filters unavailable");
    await assertWidth(width);
    const chips=await evaluate(`[...document.querySelectorAll('.ai-examples button')].map(button=>({label:button.innerText,fg:getComputedStyle(button).color,bg:getComputedStyle(button).backgroundColor,height:button.getBoundingClientRect().height}))`);
    assert.equal(chips.length,3);
    for(const chip of chips) {
      assert.ok(chip.label.trim()&&chip.height>=44);
      const colors=[brightness(chip.fg),brightness(chip.bg)].sort((a,b)=>b-a);
      assert.ok((colors[0]+.05)/(colors[1]+.05)>=4.5,`Contrast too low for ${chip.label}`);
    }
    if(width===360) {
      await until(()=>evaluate("!!document.querySelector('.giving-assistant textarea')"),"Missing assistant field");
      await evaluate("document.querySelector('.giving-assistant textarea').focus()");
      await cdp("Input.insertText",{text:"Tôi có 20 tỉ"});
      const button=await until(()=>evaluate(`(()=>{ const b=document.querySelector('.giving-assistant form button'); if(!b||b.disabled)return false;b.click();return true; })()`),"Assistant did not become interactive");
      assert.ok(button);
      await until(()=>evaluate("document.querySelector('.giving-assistant').innerText.includes('vượt mức tối đa')"),"No explanation shown for the demo cap");
      assert.ok(await evaluate("document.querySelector('.assistant-results').innerText.includes('Góp tiền mô phỏng')"));
      await assertWidth(width);
      const cashLink=await evaluate("document.querySelector('.assistant-results a[href*=\"gop=tien\"]').getAttribute('href')");
      await open(cashLink,".detail-summary");
      await until(()=>evaluate("!!document.querySelector('dialog[open] input[type=number]')"),"The cash demo form did not open");
      assert.equal(await evaluate("document.querySelector('dialog[open] input[type=number]').value"),"");
    }
    await open("/chien-dich/lop-hoc-sau-mua/ket-qua",".result-items");
    await assertWidth(width);
    assert.ok(await evaluate("document.querySelector('.result-page').innerText.includes('Đã bàn giao')"));
    await open("/chien-dich/lop-hoc-sau-mua?nhuCau=1#mon-1","#mon-1 .handoff-point");
    await assertWidth(width);
    if(width===360) {
      await until(()=>evaluate(`(()=>{const b=[...document.querySelectorAll('#mon-1 button')].find(item=>item.innerText==='Chia sẻ nhu cầu');if(!b)return false;b.click();return !!document.querySelector('#mon-1 dialog[open]');})()`),"Share dialog did not open");
      assert.equal(await evaluate("document.querySelector('#mon-1 dialog[open] input').value"),`${origin}/chien-dich/lop-hoc-sau-mua?nhuCau=1#mon-1`);
    }
    if(local) {
      if(width===360){
        for(const [role,label] of [["organizer","Người tổ chức"],["admin","Quản trị viên"]]){
          await open("/quan-tri","#staff-password");
          await until(()=>evaluate(`(()=>{const b=document.querySelector('.passbox button');if(!b)return false;if(document.querySelector('#staff-password').type==='text')return true;b.click();return false})()`),"Password visibility failed");
          await evaluate(`(()=>{const data=new DataTransfer();data.setData("text/plain","${label}: gopsuc-${role}-demo");document.querySelector('#staff-password').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))})()`);
          await until(()=>evaluate(`document.querySelector('select[name=role]').value==='${role}'`),"Wrong paste role");
          await evaluate("document.querySelector('.admin-form').requestSubmit()");
          await until(()=>evaluate(`document.body.innerText.includes("Quản trị chiến dịch")&&document.querySelector('.section-head p')?.textContent==='${label}'`).catch(()=>false),"Admin form login failed for "+role);
          await assertWidth(width);
          await snapshot(role,width);
          await evaluate("document.querySelector('.staff-report summary').click()");
          assert.equal(await evaluate("document.querySelectorAll('.staff-report tbody tr').length"),3);
          await assertWidth(width);
          await cdp("Emulation.setDeviceMetricsOverride",{width:720,height:1000,deviceScaleFactor:1,mobile:false});
          await cdp("Emulation.setEmulatedMedia",{media:"print"});
          await snapshot("print",720);
          assert.ok(await evaluate("document.querySelector('.report-scroll table').getBoundingClientRect().right<=innerWidth && !document.querySelector('.admin-grid').offsetHeight"));
          await cdp("Emulation.setEmulatedMedia",{media:"screen"});
          await cdp("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:true});
          await evaluate("document.querySelector('.staff-report summary').click();document.querySelector('.staff-filter input').focus()");
          await cdp("Input.insertText",{text:"lop hoc"});
          await until(()=>evaluate("document.querySelectorAll('.staff-directory nav a').length===1"),"Staff search failed");
          if(role==="organizer"){
            const editor=".admin-workspace .pin-editor";
            await evaluate(`document.querySelector('${editor} button').click()`);
            await until(()=>evaluate("!!document.querySelector('.pin-picker.leaflet-container')"),"Picker not loaded");
            await evaluate("(()=>{const m=document.querySelector('.pin-picker'),r=m.getBoundingClientRect();m.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+120,clientY:r.top+120}))})()");
            await until(()=>evaluate("!!document.querySelector('.chosen-pin')"),"No pin");
            const value=await evaluate(`document.querySelector('${editor} input').value`);
            assert.ok(value.includes(","));
            await evaluate(`document.querySelector('${editor}').closest('form').requestSubmit()`);
            await until(()=>evaluate("document.body.innerText.includes('Đã lưu.')"),"Save pin failed");
            await cdp("Page.reload");
            await delay(750);
            await until(()=>evaluate(`document.querySelector('${editor} input')?.value===${JSON.stringify(value)}`),"Pin lost after reload");
            console.log("Organizer pin saved after reload");
            await open("/quan-tri?chien=lop-hoc-sau-mua&muc=handoff#ban-giao",".handoff-finder input");
            await delay(350);
            await evaluate("document.querySelector('.handoff-finder input').focus()");
            await cdp("Input.insertText",{text:handoffCode});
            await evaluate("document.querySelector('.handoff-finder form').requestSubmit()");
            await until(()=>evaluate("!!document.querySelector('.handoff-result input[name=actual]')"),"Organizer cannot find pledge");
            await evaluate("document.querySelector('.handoff-result input[name=actual]').value='2';document.querySelector('.handoff-result form').requestSubmit()");
            await until(()=>evaluate("document.querySelector('.handoff-result')?.innerText.includes('Đã nhận hiện vật')"),"Handoff failed");
            await open("/tra-cuu?ma="+handoffCode,".ticket");
            assert.ok(await evaluate("document.querySelector('.ticket').textContent.includes('Đã nhận 2 bộ')"));
            await snapshot("received",width);
            await open("/quan-tri",".staff-directory");
            await delay(450);
            console.log("Pledged three, organizer received two, donor receipt reflected actual quantity");
          }
          await evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText==='Đăng xuất').click()");
          await until(()=>evaluate("!!document.querySelector('#staff-password')"),"Staff logout failed");
        }
        console.log("Both staff role form logins passed");
      }
      await open("/tro-ly",".chat-transcript");await assertWidth(width);
      if(width===360) {
        await until(()=>evaluate(`(()=>{const b=document.querySelector('.chat-examples button');if(!b)return true;b.click();return !!document.querySelector('.chat-question');})()`),"The chat example did not send");
        await until(()=>evaluate("!!document.querySelector('.chat-results a')"),"No available opportunity was shown");
        await evaluate("document.querySelector('.chat-form textarea').focus()");
        await cdp("Input.insertText",{text:"Chỉ 5 bộ thôi"});
        await until(()=>evaluate(`(()=>{const b=document.querySelector('.chat-form button');if(b.disabled)return false;b.click();return true;})()`),"Follow-up could not be sent");
        await until(()=>evaluate("[...document.querySelectorAll('.chat-results a')].at(-1)?.href.includes('soLuong=5')"),"Did not preserve the prior item in follow-up");
      }
      await open("/tai-khoan",".account-page");await assertWidth(width);
      if(width===360) {
        await until(()=>evaluate(`(()=>{const b=[...document.querySelectorAll('.member-sign-in .row button')].find(x=>x.textContent==='Đăng ký');b?.click();return !!document.querySelector('input[name=display_name]');})()`),"Registration form did not open");
        const type=async (name,text)=>{await evaluate(`document.querySelector('[name=${name}]').focus()`);await cdp("Input.insertText",{text});};
        await type("display_name","Tài khoản kiểm thử");
        await type("username",`smoke_${Date.now()}`);
        await type("password","demo-browser-testing-password");
        await evaluate("document.querySelector('.member-sign-in form').requestSubmit()");
        await until(()=>evaluate("!!document.querySelector('.member-grid')"),"Member profile did not open after registration");
        await snapshot("member",width);
        await type("area","Huế");
        await evaluate("document.querySelector('.member-grid form').requestSubmit()");
        await until(()=>evaluate("document.querySelector('.member-grid')?.innerText.includes('Đã lưu hồ sơ.')"),"Profile did not save");
        await cdp("Page.reload");
        await until(()=>evaluate("document.readyState==='complete'&&document.querySelector('[name=area]')?.value==='Huế'"),"Profile change did not persist");
        await assertWidth(width);
      }
    }
    console.log(`${width}px: assistant contrast, campaign, results and no horizontal overflow verified.`);
  }
} finally {
  socket?.close();chrome.kill();
  await Promise.race([done,delay(2000)]);
  await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:150}).catch(()=>{});
}
