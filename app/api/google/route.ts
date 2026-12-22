import {NextRequest,NextResponse} from "next/server";
import {randomBytes} from "node:crypto";
import {createRemoteJWKSet,jwtVerify} from "jose";
import {assertSameOrigin,boundedJson} from "../../../lib/api-guards.server";
import {requester,takeRequestSlot} from "../../../lib/request-limits.server";
import {googleMember,memberSessionSeconds} from "../../../lib/member-account.server";
import {memberSessionCookie} from "../../../lib/member-account";
import {z} from "zod";

const keys=createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const cookie="gs_google_nonce";
export async function POST(req:NextRequest){
  const origin=assertSameOrigin(req);
  const audience=process.env.GOOGLE_CLIENT_ID?.trim();
  const error=(status:number)=>NextResponse.json({error:"Không thể đăng nhập Google. Hãy thử lại."},{status});
  if(!origin||!audience)return error(403);
  if(!await takeRequestSlot("google",requester(req.headers),20,600000))return error(429);
  const opts={secure:origin.startsWith("https:"),httpOnly:true,sameSite:"strict" as const,path:"/"};
  const body=await boundedJson(req,8000);
  if(z.strictObject({start:z.literal(true)}).safeParse(body).success){
    const nonce=randomBytes(32).toString("hex"),res=NextResponse.json({nonce});
    res.cookies.set(cookie,nonce,{...opts,maxAge:600});return res;
  }
  const input=z.object({credential:z.string().max(7000)}).safeParse(body);
  const nonce=req.cookies.get(cookie)?.value;
  if(!input.success||!nonce||!/^[a-f0-9]{64}$/.test(nonce))return error(400);
  const jwt=await jwtVerify(input.data.credential,keys,{audience,issuer:["accounts.google.com","https://accounts.google.com"],algorithms:["RS256"],requiredClaims:["exp","sub","iat","nonce"],maxTokenAge:"10m"}).catch(()=>null);
  if(!jwt||jwt.payload.nonce!==nonce||!jwt.payload.sub||!await takeRequestSlot("google-consumed",nonce,1,700000))return error(401);
  const token=await googleMember(jwt.payload.sub,String(jwt.payload.name??""),req.cookies.get(memberSessionCookie)?.value);
  const res=NextResponse.json({ok:true});res.cookies.delete(cookie);
  res.cookies.set(memberSessionCookie,token,{...opts,maxAge:memberSessionSeconds});return res;
}
