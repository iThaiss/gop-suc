import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {acceptTest} from "../lib/sepay.server.ts";
import {contribute,confirmCash,receipt,testMemo} from "../lib/db.ts";
delete process.env.DATABASE_URL;
process.env.DATABASE_FILE=":memory:";

test("SePay Test Mode: chỉ nhận đúng phiếu, đúng chữ ký và ghi nhận một lần",async()=>{
  const config={account:"test",secret:"local-sandbox-only"};
  const input={slug:"lop-hoc-sau-mua",kind:"cash" as const,amount:50000,sepay:true};
  const {gift,actionToken}=await contribute(input);
  assert.equal(actionToken,null);
  await assert.rejects(confirmCash(gift.code,"a".repeat(64)));
  const send=(change:object={},secret=config.secret,age=0)=>{
    const raw=JSON.stringify({id:1,accountNumber:config.account,transferType:"in",transferAmount:input.amount,content:"TEST "+testMemo(gift.code),...change});
    const time=String(Math.floor(Date.now()/1000)-age);
    const sig=createHmac("sha256",secret).update(time+"."+raw).digest("hex");
    return acceptTest(raw,new Headers({"x-sepay-timestamp":time,"x-sepay-signature":"sha256="+sig}),config);
  };
  assert.equal(await send({},"wrong"),401);
  assert.equal(await send({},config.secret,400),401);
  for(const change of [{accountNumber:"other"},{transferAmount:100},{transferType:"out"},{content:"other"}])assert.equal(await send(change),422);
  assert.equal((await receipt(gift.code))?.status,"pending");
  assert.deepEqual(await Promise.all([send(),send()]),[200,200]);
  assert.equal((await receipt(gift.code))?.status,"confirmed");
  const second=await contribute(input);
  assert.equal(await send({content:testMemo(second.gift.code)}),422);
});
