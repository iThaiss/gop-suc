import { NextRequest,NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin,boundedJson } from "../../../lib/api-guards.server";
import { memberFields,memberSessionCookie,passwordInput,usernameInput } from "../../../lib/member-account";
import { makeRecovery,recover,bookmark,changeMemberPassword,createMember,editMember,MemberError,memberSessionSeconds,signInMember,signOutMember } from "../../../lib/member-account.server";
import { requester,takeRequestSlot } from "../../../lib/request-limits.server";

const basic={username:usernameInput,password:passwordInput};
const input=z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("register"),...basic,display_name:memberFields.shape.display_name}),
  z.strictObject({action:z.literal("login"),...basic}),
  z.strictObject({action:z.literal("profile"),...memberFields.shape}),
  z.strictObject({action:z.literal("password"),current:passwordInput,next:passwordInput}),
  z.strictObject({action:z.literal("bookmark"),slug:z.string().min(1).max(128),save:z.boolean()}),
  z.strictObject({action:z.literal("makeRecovery"),password:passwordInput}),
  z.strictObject({action:z.literal("recover"),...basic,recovery:z.string().trim().regex(/^[a-f0-9]{40}$/)}),
  z.strictObject({action:z.literal("logout")}),
]);
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"private, no-store"}});

export async function POST(request:NextRequest) {
  const origin=assertSameOrigin(request);
  if(!origin) return json({error:"Nguồn yêu cầu không hợp lệ."},403);
  const parsed=input.safeParse(await boundedJson(request,3500));
  if(!parsed.success) return json({error:"Kiểm tra thông tin nhập. Tên đăng nhập dùng chữ thường, số hoặc dấu gạch dưới; mật khẩu từ 12 đến 128 ký tự."},400);
  const action=parsed.data;
  const token=request.cookies.get(memberSessionCookie)?.value;
  const secure=origin.startsWith("https:");
  const base={httpOnly:true,secure,sameSite:"strict" as const,path:"/"};
  try {
    const ip=requester(request.headers);
    const sensitive=action.action==="recover"||action.action==="makeRecovery"||action.action==="login"||action.action==="register"||action.action==="password";
    if(!await takeRequestSlot(`member:${action.action}`,ip,action.action==="register"?4:sensitive?8:40,sensitive?600_000:60_000)
      ||(action.action==="login"&&!await takeRequestSlot("member:login-account",action.username,15,600_000))) {
      return json({error:"Quá nhiều thao tác. Vui lòng thử lại sau."},429);
    }
    if(action.action==="makeRecovery")return json(await makeRecovery(token,action.password));
    if(action.action==="recover")return json(await recover(action.username,action.recovery,action.password));
    if(action.action==="bookmark")return json(await bookmark(token,action.slug,action.save));
    if(action.action==="logout") {
      await signOutMember(token);
      const response=json({ok:true});response.cookies.set(memberSessionCookie,"",{...base,maxAge:0});return response;
    }
    if(action.action==="profile") return json({profile:await editMember(token,action)});
    const next=action.action==="register"?await createMember(action.username,action.display_name,action.password,token)
      :action.action==="login"?await signInMember(action.username,action.password,token)
      :await changeMemberPassword(token,action.current,action.next);
    const response=json({profile:next.profile},action.action==="register"?201:200);
    response.cookies.set(memberSessionCookie,next.token,{...base,maxAge:memberSessionSeconds});
    return response;
  } catch(error) {
    if(error instanceof MemberError) return json({error:error.message},error.status);
    console.error("Member account request failed");
    return json({error:"Chưa xử lý được tài khoản. Vui lòng thử lại sau."},500);
  }
}
