import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { all, get, transaction } from "./db.ts";
import type { MemberFields, MemberProfile } from "./member-account.ts";

const policy={N:1<<15,r:8,p:3,maxmem:48*1024*1024};
const zeroSalt=Buffer.alloc(16);
const emptyDigest=Buffer.alloc(32);
const digest=(value:string)=>createHash("sha256").update(value).digest("hex");
const validToken=(value:string|undefined):value is string=>Boolean(value&&/^[a-f0-9]{64}$/.test(value));
const publicFields="username,display_name,area,about";
const joinedFields="m.username,m.display_name,m.area,m.about";
export const memberSessionSeconds=7*24*3600;
export class MemberError extends Error {readonly status:number;constructor(message:string,status:number){super(message);this.status=status;}}

function derive(pass:string,salt:Buffer):Promise<Buffer> {
  return new Promise((resolve,reject)=>scrypt(pass,salt,32,policy,(error,key)=>error?reject(error):resolve(key)));
}

export async function memberId(token?:string){
  if(!validToken(token))return null;
  return (await get<{member_id:string}>("SELECT member_id FROM member_sessions WHERE token_hash=? AND expires_at>?",digest(token),Date.now()))?.member_id??null;
}

export async function makeRecovery(token:string|undefined,password:string){
  const id=await memberId(token);
  if(!id)throw new MemberError("Hãy đăng nhập lại.",401);
  const account=await get<{password_hash:string}>("SELECT password_hash FROM member_accounts WHERE id=?",id);
  if(!account||!await verify(password,account.password_hash))throw new MemberError("Sai mật khẩu.",403);
  return transaction(async()=>{
    if(await memberId(token)!==id)throw new MemberError("Phiên đã hết hạn.",401);
    const recovery=randomBytes(20).toString("hex");
    await all("INSERT INTO identities(member_id,recovery_hash) VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET recovery_hash=excluded.recovery_hash",id,digest("recover:"+recovery));
    return {recovery};
  });
}

export async function recover(username:string,recovery:string,password:string){
  const secret=await encode(password);
  return transaction(async()=>{
    const row=await get<{member_id:string}>("UPDATE identities SET recovery_hash=NULL WHERE recovery_hash=? AND member_id=(SELECT id FROM member_accounts WHERE username=?) RETURNING member_id",digest("recover:"+recovery),username);
    if(!row)throw new MemberError("Tên đăng nhập hoặc mã khôi phục không đúng.",400);
    await all("UPDATE member_accounts SET password_hash=? WHERE id=?",secret,row.member_id);
    await all("DELETE FROM member_sessions WHERE member_id=?",row.member_id);
    return {ok:true};
  });
}

export async function googleMember(sub:string,name:string,token?:string){
  const placeholder=await encode(randomBytes(48).toString("hex"));
  return transaction(async()=>{
    let id=(await get<{member_id:string}>("SELECT member_id FROM identities WHERE google_sub=?",sub))?.member_id;
    if(!id){
      id=randomBytes(16).toString("hex");
      await all("INSERT INTO member_accounts(id,username,display_name,password_hash) VALUES(?,?,?,?)",id,"gg_"+randomBytes(9).toString("hex"),name.trim().length>=2?name.trim().slice(0,60):"Thành viên",placeholder);
      await all("INSERT INTO identities(member_id,google_sub) VALUES(?,?)",id,sub);
    }
    return issue(id,token);
  });
}

export async function savedSlugs(token?:string){
  if(!validToken(token))return [];
  const rows=await all<{reference:string}>("SELECT l.reference FROM member_library l JOIN member_sessions s ON s.member_id=l.member_id WHERE s.token_hash=? AND s.expires_at>? AND l.kind='saved'",digest(token),Date.now());
  return rows.map(r=>r.reference);
}

export async function library(token?:string) {
  if(!validToken(token))return [];
  return all<{kind:"gift"|"shift"|"saved";reference:string;slug:string;title:string;status:string;amount:number|null;actual:number|null;unit:string|null;item:string|null;startsAt:string|null}>(`
    SELECT l.kind,l.reference,c.slug,c.title,COALESCE(r.status,b.status,c.status) AS status,
      r.amount,r.actual,n.unit,COALESCE(n.name,v.title) AS item,v.startsAt
    FROM member_sessions s JOIN member_library l ON s.member_id=l.member_id
    LEFT JOIN receipts r ON l.kind='gift' AND l.reference=r.code
    LEFT JOIN needs n ON n.id=r.needId
    LEFT JOIN volunteer_bookings b ON l.kind='shift' AND l.reference=b.code
    LEFT JOIN volunteer_shifts v ON v.id=b.shiftId
    JOIN campaigns c ON c.slug=CASE WHEN l.kind='saved' THEN l.reference ELSE COALESCE(r.slug,v.slug) END
    WHERE s.token_hash=? AND s.expires_at>? AND c.status!='draft'
    ORDER BY l.added DESC,l.reference`,digest(token),Date.now());
}

export async function bookmark(token:string|undefined,slug:string,save:boolean){
  if(!validToken(token))throw new MemberError("Hãy đăng nhập để lưu chiến dịch.",401);
  return transaction(async()=>{
    const member=await get<{member_id:string}>("SELECT member_id FROM member_sessions WHERE token_hash=? AND expires_at>?",digest(token),Date.now());
    if(!member)throw new MemberError("Hãy đăng nhập lại.",401);
    if(save){
      if(!await get("SELECT slug FROM campaigns WHERE slug=? AND status!='draft'",slug))throw new MemberError("Không tìm thấy chiến dịch.",404);
      await all("INSERT INTO member_library(member_id,kind,reference,added) VALUES(?,'saved',?,?) ON CONFLICT DO NOTHING",member.member_id,slug,Date.now());
    }else await all("DELETE FROM member_library WHERE member_id=? AND kind='saved' AND reference=?",member.member_id,slug);
    return {saved:save};
  });
}
async function encode(pass:string) {
  const salt=randomBytes(16);
  return `s1:${salt.toString("hex")}:${(await derive(pass,salt)).toString("hex")}`;
}
async function verify(pass:string,stored?:string) {
  const value=stored?.match(/^s1:([0-9a-f]{32}):([0-9a-f]{64})$/);
  const derived=await derive(pass,value?Buffer.from(value[1],"hex"):zeroSalt);
  return timingSafeEqual(derived,value?Buffer.from(value[2],"hex"):emptyDigest)&&Boolean(value);
}

async function issue(id:string,oldToken?:string) {
  const now=Date.now();
  await all("DELETE FROM member_sessions WHERE expires_at<=?",now);
  if(validToken(oldToken)) await all("DELETE FROM member_sessions WHERE token_hash=?",digest(oldToken));
  const token=randomBytes(32).toString("hex");
  await all("INSERT INTO member_sessions(token_hash,member_id,expires_at) VALUES(?,?,?)",digest(token),id,now+memberSessionSeconds*1000);
  return token;
}

export async function memberProfile(token?:string) {
  if(!validToken(token)) return null;
  const profile=await get<MemberProfile>(`SELECT ${joinedFields} FROM member_sessions s JOIN member_accounts m ON m.id=s.member_id WHERE s.token_hash=? AND s.expires_at>?`,digest(token),Date.now());
  return profile?{...profile}:null;
}

export async function createMember(username:string,displayName:string,password:string,oldToken?:string) {
  const secret=await encode(password);
  return transaction(async()=>{
    const id=randomBytes(16).toString("hex");
    const profile=await get<MemberProfile>(`INSERT INTO member_accounts(id,username,display_name,password_hash) VALUES(?,?,?,?) ON CONFLICT(username) DO NOTHING RETURNING ${publicFields}`,id,username,displayName,secret);
    if(!profile) throw new MemberError("Tên đăng nhập này đã được dùng.",409);
    return {profile,token:await issue(id,oldToken)};
  });
}

export async function signInMember(username:string,password:string,oldToken?:string) {
  const row=await get<{id:string;password_hash:string}>("SELECT id,password_hash FROM member_accounts WHERE username=?",username);
  if(!await verify(password,row?.password_hash)||!row) throw new MemberError("Tên đăng nhập hoặc mật khẩu không đúng.",401);
  return transaction(async()=>{
    const profile=await get<MemberProfile>(`SELECT ${publicFields} FROM member_accounts WHERE id=? AND password_hash=?`,row.id,row.password_hash);
    if(!profile) throw new MemberError("Tên đăng nhập hoặc mật khẩu không đúng.",401);
    return {profile,token:await issue(row.id,oldToken)};
  });
}

export async function editMember(token:string|undefined,fields:MemberFields) {
  if(!validToken(token)) throw new MemberError("Bạn cần đăng nhập.",401);
  return transaction(async()=>{
    const result=await get<MemberProfile>(`UPDATE member_accounts SET display_name=?,area=?,about=? WHERE id=(SELECT member_id FROM member_sessions WHERE token_hash=? AND expires_at>?) RETURNING ${publicFields}`,fields.display_name,fields.area,fields.about,digest(token),Date.now());
    if(!result) throw new MemberError("Phiên đã hết hạn. Hãy đăng nhập lại.",401);
    return result;
  });
}

export async function changeMemberPassword(token:string|undefined,current:string,next:string) {
  if(!validToken(token)) throw new MemberError("Bạn cần đăng nhập.",401);
  const tokenHash=digest(token);
  const row=await get<{id:string;password_hash:string}>("SELECT m.id,m.password_hash FROM member_sessions s JOIN member_accounts m ON m.id=s.member_id WHERE s.token_hash=? AND s.expires_at>?",tokenHash,Date.now());
  if(!row) throw new MemberError("Phiên đã hết hạn. Hãy đăng nhập lại.",401);
  if(!await verify(current,row.password_hash)) throw new MemberError("Mật khẩu hiện tại không đúng.",400);
  if(current===next) throw new MemberError("Hãy chọn một mật khẩu mới khác mật khẩu hiện tại.",400);
  const secret=await encode(next);
  return transaction(async()=>{
    const result=await get<MemberProfile>(`UPDATE member_accounts SET password_hash=? WHERE id=? AND password_hash=? AND EXISTS(SELECT 1 FROM member_sessions WHERE token_hash=? AND expires_at>?) RETURNING ${publicFields}`,secret,row.id,row.password_hash,tokenHash,Date.now());
    if(!result) throw new MemberError("Phiên đã thay đổi. Hãy đăng nhập lại.",401);
    await all("UPDATE identities SET recovery_hash=NULL WHERE member_id=?",row.id);
    await all("DELETE FROM member_sessions WHERE member_id=?",row.id);
    return {profile:result,token:await issue(row.id)};
  });
}

export async function signOutMember(token?:string) {
  if(validToken(token)) await all("DELETE FROM member_sessions WHERE token_hash=?",digest(token));
}
