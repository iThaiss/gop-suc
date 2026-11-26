import assert from "node:assert/strict";
import test from "node:test";
import { emptyAssistFilters } from "../lib/assist.ts";
import { openRouterConfig, openRouterInterpret, potentiallyPrivate } from "../lib/openrouter-assist.server.ts";

const config={key:"only-for-mock-tests",model:"google/gemini-3.1-flash-lite"};
const query="Mình có 15 bộ dụng cụ nhưng chỉ góp 5 bộ ở Quảng Nam, không góp tiền; mình có thể phụ đóng gói sáng Chủ nhật";
const filters={...emptyAssistFilters,modes:["goods","volunteer"],items:[{topic:"learning",quantity:5,unit:"bộ"}],location:"Quảng Nam",day:"sun",part:"morning",role:"đóng gói"};
const payload=(value:unknown, finish_reason="stop")=>Response.json({choices:[{finish_reason,message:{content:JSON.stringify(value)}}]});
const signal=new AbortController().signal;
const now=Date.parse("2026-11-26T18:00:00Z");

test("requires a key and a pinned model, blocks automatic model routing",()=>{
  assert.equal(openRouterConfig({}),null);
  assert.deepEqual(openRouterConfig({OPENROUTER_API_KEY:` ${config.key} `}),config);
  for(const model of ["openrouter/auto","google/gemini-3.1-flash-lite:free","https://example.com/model"]) {
    assert.equal(openRouterConfig({OPENROUTER_API_KEY:config.key,OPENROUTER_MODEL:model}),null);
  }
});

test("only transmits opt-in query and strict input format, validates returned filters",async()=>{
  const result=await openRouterInterpret(query,config,now,signal,async(url,init)=>{
    assert.equal(url,"https://openrouter.ai/api/v1/chat/completions");
    assert.equal(init?.redirect,"error");
    assert.equal(init?.cache,"no-store");
    assert.equal(new Headers(init?.headers).get("authorization"),`Bearer ${config.key}`);
    const body=JSON.parse(String(init?.body));
    assert.equal(body.model,config.model);
    assert.equal(body.messages.length,2);
    assert.deepEqual(body.messages[1],{role:"user",content:query});
    assert.match(body.messages[0].content,/2026-11-27/);
    assert.equal(body.response_format.json_schema.strict,true);
    assert.equal(body.response_format.json_schema.schema.additionalProperties,false);
    assert.equal(body.provider.zdr,true);
    assert.equal(body.provider.data_collection,"deny");
    assert.equal(body.provider.require_parameters,true);
    assert.equal(body.tools,undefined);
    assert.equal(body.max_tokens,520);
    return payload({filters,unclearSchedule:false});
  });
  assert.deepEqual(result,{filters,needsTime:false});
});

test("does not call the provider for likely personal data or cancelled requests",async()=>{
  let calls=0;
  for(const input of ["Mình ở Quảng Nam, 090 123 4567", "Email: me@example.com", "STK 1234567890", "Mã phiếu của mình", "địa chỉ nhà 5", "tên tôi là Thái", "Góp 100k https://test.invalid"]) {
    assert.equal(potentiallyPrivate(input),true,input);
    assert.equal(await openRouterInterpret(input,config,now,signal,async()=>{calls++;return new Response();}),null);
  }
  assert.equal(await openRouterInterpret(query,config,now,AbortSignal.abort(),async()=>{calls++;return new Response();}),null);
  assert.equal(calls,0);
  assert.equal(potentiallyPrivate(query),false);
  assert.equal(potentiallyPrivate("Mình chỉ góp 500.000đ vào ngày 30/11/2026"),false);
});

test("fails closed for paid API errors, malformed responses, invented locations and invalid filters",async()=>{
  for(const send of [
    ()=>new Response(null,{status:402}),()=>new Response(null,{status:429}),()=>new Response("{not JSON"),
    ()=>new Response("A".repeat(33_000)),()=>{throw Error("network down");},()=>payload({filters,unclearSchedule:false},"length"),
    ()=>payload({filters:{...filters,location:"Huế"},unclearSchedule:false}),
    ()=>payload({filters:{...filters,items:[{topic:"learning",quantity:123_000,unit:"bộ"}]},unclearSchedule:false}),
    ()=>payload({filters:{...filters,date:"2026-02-30"},unclearSchedule:false}),
    ()=>payload({filters:{...filters,modes:["goods","goods"]},unclearSchedule:false}),
    ()=>payload({filters,unclearSchedule:false,unexpected:"none"}),
  ]) assert.equal(await openRouterInterpret(query,config,now,signal,async()=>send()),null);
});

test("ambiguous volunteer time cannot silently become a specific day or shift",async()=>{
  const result=await openRouterInterpret(query,config,now,signal,async()=>payload({filters,unclearSchedule:true}));
  assert.deepEqual(result,{filters:{...filters,day:"any",part:"any"},needsTime:true});
});
