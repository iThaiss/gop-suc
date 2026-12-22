import {createHmac,timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {settleTestPayment} from "./db.ts";

export function sandbox(){
  const secret=process.env.SEPAY_TEST_SECRET,account=process.env.SEPAY_TEST_ACCOUNT?.trim();
  return secret&&secret.length>=16&&account?{secret,account}:null;
}
const event=z.object({
  id:z.number().int().positive(),accountNumber:z.string(),transferType:z.literal("in"),
  transferAmount:z.number().int().positive(),content:z.string()
});
export async function acceptTest(raw:string,headers:Headers,config:NonNullable<ReturnType<typeof sandbox>>){
  const time=headers.get("x-sepay-timestamp")??"",sig=headers.get("x-sepay-signature")??"";
  if(!/^\d{10}$/.test(time)||Math.abs(Date.now()/1000-Number(time))>300||!/^sha256=[a-f0-9]{64}$/.test(sig))return 401;
  const digest=createHmac("sha256",config.secret).update(time+"."+raw).digest();
  if(!timingSafeEqual(digest,Buffer.from(sig.slice(7),"hex")))return 401;
  let data:unknown;
  try{data=JSON.parse(raw)}catch{return 400}
  const txn=event.safeParse(data).data;
  if(!txn||txn.accountNumber!==config.account)return 422;
  const matches=txn.content.toUpperCase().match(/\bGS[A-F0-9]{16}\b/g);
  if(matches?.length!==1)return 422;
  return await settleTestPayment(txn.id,matches[0],txn.transferAmount)?200:422;
}
