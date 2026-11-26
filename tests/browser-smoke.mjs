import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Use a throwaway headless browser, never the user's profile or a signed-in tab.
const executable=process.env.GOPSUC_CHROME_PATH;
if(!executable||!process.argv[2]) throw Error("Set GOPSUC_CHROME_PATH and pass the demo URL.");
const origin=new URL(process.argv[2]).origin;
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

  await cdp("Page.enable");
  for(const width of [360,768,1440]) {
    await cdp("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width===360});
    await open("/#tim-cach-gop",".ai-examples button");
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
    console.log(`${width}px: assistant contrast, campaign, results and no horizontal overflow verified.`);
  }
} finally {
  socket?.close();chrome.kill();
  await Promise.race([done,delay(2000)]);
  await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:150}).catch(()=>{});
}
