import assert from "node:assert/strict";
import test from "node:test";
import { localChatPlan } from "../lib/chat.ts";
import { openRouterDialogue } from "../lib/openrouter-assist.server.ts";

const date=Date.parse("2026-12-03T03:00:00Z");
const examples=["Đà Nẵng","Huế","Quảng Nam"];
const initial="Mình có 15 bộ dụng cụ học tập ở Quảng Nam";
const setup={key:"tests-only-key",model:"google/gemini-3.1-flash-lite"};

test("chat giữ ý định khi hỏi tiếp về số lượng hoặc khu vực",()=>{
  const plan=localChatPlan([initial,"Chỉ 5 bộ thôi","Ở Huế thì sao?"],examples,date);
  assert.equal(plan.intent,"match");assert.equal(plan.filters.location,"Huế");assert.equal(plan.filters.items[0].quantity,5);
  assert.equal(localChatPlan([initial,"Làm sao tra cứu phiếu?"],examples,date).intent,"lookup");
  assert.equal(localChatPlan(["Tôi có 20 tỉ"],examples,date).filters.money,null);
});

test("chat truyền câu hỏi gần nhất và ngữ cảnh, không có công cụ hay quyền ghi",async()=>{
  const turns=[initial,"Chỉ 5 bộ thôi"];
  const plan=localChatPlan(turns,examples,date);
  const result=await openRouterDialogue(turns,setup,date,new AbortController().signal,async(url,init)=>{
    assert.equal(url,"https://openrouter.ai/api/v1/chat/completions");
    const body=JSON.parse(String(init?.body));
    assert.equal(body.tools,undefined);
    assert.deepEqual(JSON.parse(body.messages[1].content),turns);
    assert.equal(body.provider.zdr,true);
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({intent:"match",answer:"Bạn có thể góp 5 bộ.",filters:plan.filters,unclearSchedule:false})}}]});
  });
  assert.equal(result?.filters.items[0].quantity,5);
  assert.equal(result?.answer,"Bạn có thể góp 5 bộ.");
  let sent=false;
  assert.equal(await openRouterDialogue(["Email test@example.invalid","Cho tôi xem ở Huế"],setup,date,new AbortController().signal,async()=>{sent=true;return Response.json({});}),null);
  assert.equal(sent,false);
});
