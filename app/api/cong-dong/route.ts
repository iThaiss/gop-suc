import {NextRequest,NextResponse} from "next/server";
import {assertSameOrigin,boundedJson} from "../../../lib/api-guards.server";
import {memberSessionCookie} from "../../../lib/member-account";
import {memberId} from "../../../lib/member-account.server";
import {sessionCookie,sessionRole} from "../../../lib/session";
import {hubInput,mutate} from "../../../lib/community.server";
import {campaign,expenses,RuleError} from "../../../lib/db";
import {requester,takeAiSlot,takeRequestSlot} from "../../../lib/request-limits.server";
import {potentiallyPrivate,writeNarrative} from "../../../lib/openrouter-assist.server";

const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(req:NextRequest){
  if(!assertSameOrigin(req))return json({error:"Nguồn không hợp lệ."},403);
  const data=hubInput.safeParse(await boundedJson(req,6400)).data;
  if(!data)return json({error:"Kiểm tra độ dài và định dạng thông tin."},400);
  try{
    const token=req.cookies.get(memberSessionCookie)?.value;
    const staff=["audit","review","hide"].includes(data.action);
    const admin=staff&&await sessionRole(req.cookies.get(sessionCookie)?.value)==="admin";
    if(staff&&!admin)return json({error:"Chỉ quản trị viên."},403);
    if(!staff&&!await memberId(token))return json({error:"Hãy đăng nhập để tiếp tục."},401);
    if(!await takeRequestSlot("hub:"+data.action,requester(req.headers),data.action==="propose"?4:data.action==="comment"?10:35,60000))return json({error:"Thử lại sau một phút."},429);
    if(data.action==="draft"||data.action==="audit"){
      let facts:unknown;
      const checks:string[]=[];
      if(data.action==="audit"){
        const c=await campaign(data.slug);
        if(!c||c.status==="draft")throw new RuleError("Chưa công bố.");
        const bills=await expenses(data.slug);
        const keys=new Set<string>();
        const entries=bills.map(b=>{
          const key=b.created.slice(0,10)+":"+b.amount;
          if(keys.has(key))checks.push("Khoản #"+b.id+": trùng ngày và số tiền với khoản khác.");
          if(Number(b.amount)>c.received/2)checks.push("Khoản #"+b.id+": hơn 50% tổng thu.");
          if(!b.photo_sha)checks.push("Khoản #"+b.id+": chưa có ảnh công khai.");
          keys.add(key);
          return {id:b.id,date:b.created.slice(0,10),amount:b.amount,photo:!!b.photo_sha};
        });
        facts={received:c.received,spent:c.spent,balance:c.received-c.spent,latest:entries.slice(0,25),checks:checks.slice(0,8)};
      }else{
        if(potentiallyPrivate([data.title,data.notes,data.location].join(" ")))throw new RuleError("Bỏ thông tin riêng tư trước khi dùng AI.");
        facts=data;
      }
      const allowed=await takeAiSlot(req.headers);
      const text=allowed?await writeNarrative(data.action,facts,req.signal):null;
      return json({text,checks:checks.slice(0,15),notice:text?"":allowed?"AI chưa phản hồi, hãy thử lại.":"Đã hết lượt AI tạm thời."});
    }
    await mutate(data,token,admin);
    return json({ok:true});
  }catch(e){
    if(e instanceof RuleError)return json({error:e.message},409);
    return json({error:"Chưa xử lý được. Vui lòng thử lại."},500);
  }
}
