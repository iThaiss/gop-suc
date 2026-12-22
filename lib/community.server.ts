import {validPin} from "./coordinates.ts";
import {randomBytes} from "node:crypto";
import {z} from "zod";
import {all,get,campaign,manage,RuleError,transaction} from "./db.ts";
import {categories,covers} from "./domain.ts";
import {memberId} from "./member-account.server.ts";
const uid=()=>randomBytes(16).toString("hex");
const str=(max:number,min=1)=>z.string().trim().min(min).max(max);
const slug=str(70).regex(/^[a-z0-9-]+$/),id=str(32).regex(/^[a-f0-9]{32}$/);
const pin=z.string().trim().max(48).refine(validPin);
const pitch={title:str(100,5),location:str(60,2),category:z.enum(categories),goal:z.number().int().min(1000).max(1_000_000_000)};
export const hubInput=z.discriminatedUnion("action",[
  z.object({action:z.literal("creator"),label:str(60,2),bio:str(400,10),proof:str(400,8)}),
  z.object({action:z.literal("propose"),revision:slug.optional(),...pitch,pin:pin.optional(),cover:z.enum(covers),description:str(900,30)}),
  z.object({action:z.literal("review"),kind:z.enum(["creator","proposal"]),key:slug,approve:z.boolean(),note:z.string().trim().max(200)}),
  z.object({action:z.literal("follow"),slug,enable:z.boolean()}),
  z.object({action:z.literal("read")}),
  z.object({action:z.literal("comment"),slug,body:str(500),parent:id.optional()}),
  z.object({action:z.literal("hide"),id}),
  z.object({action:z.literal("draft"),...pitch,notes:str(500,8)}),
  z.object({action:z.literal("audit"),slug}),
  z.object({action:z.literal("setPin"),slug,pin}),
  z.object({action:z.literal("news"),slug,title:str(90,4),body:str(600,12)})
]);
export type Creator={id:string;label:string;bio:string;state:string};
export type Proposal={cover:string;pin:string;current_pin?:string;slug:string;creator:string;state:string;title:string;description:string;category:string;goal:number;location:string;feedback:string};
export type Comment={id:string;parent:string|null;author:string;body:string;created:number;host:number};
export const myCreator=(member:string)=>get<Creator&{feedback:string}>("SELECT id,label,bio,state,feedback FROM creators WHERE member_id=?",member);
export const myProjects=(creator:string)=>all<Proposal>("SELECT p.*,c.pin AS current_pin FROM proposals p LEFT JOIN campaigns c ON c.slug=p.slug WHERE p.creator=? ORDER BY p.created DESC",creator);
export const hostFor=(slug:string)=>get<Creator>("SELECT o.id,o.label,o.bio,o.state FROM proposals p JOIN creators o ON p.creator=o.id WHERE p.slug=? AND p.state='approved'",slug);
export const notes=(member:string)=>all<{id:string;slug:string|null;message:string;seen:number;created:number;title:string|null}>("SELECT n.id,n.slug,n.message,n.seen,n.created,c.title FROM notices n LEFT JOIN campaigns c ON n.slug=c.slug WHERE n.member_id=? ORDER BY n.created DESC LIMIT 40",member);
export const threads=(slug:string)=>all<Comment>(`SELECT d.id,d.parent,d.author,d.body,d.created,CASE WHEN o.id IS NOT NULL THEN 1 ELSE 0 END AS host
  FROM discussion d LEFT JOIN proposals p ON p.slug=d.slug AND p.state='approved'
  LEFT JOIN creators o ON p.creator=o.id AND d.member_id=o.member_id
  WHERE d.slug=? AND d.hidden=0 AND (d.parent IS NULL OR EXISTS(SELECT 1 FROM discussion t WHERE t.id=d.parent AND t.hidden=0))
  ORDER BY d.created DESC LIMIT 120`,slug);
export const following=(member:string)=>all<{slug:string;title:string}>("SELECT c.title,c.slug FROM follows f JOIN campaigns c ON f.slug=c.slug WHERE f.member_id=? AND c.status!='draft' ORDER BY f.since DESC",member);
export const awards=(member:string)=>all<{code:string;title:string;location:string;startsAt:string;project:string}>(`SELECT b.code,v.title,v.location,v.startsAt,c.title AS project
  FROM member_library l JOIN volunteer_bookings b ON b.code=l.reference JOIN volunteer_shifts v ON v.id=b.shiftId JOIN campaigns c ON v.slug=c.slug
  WHERE l.kind='shift' AND l.member_id=? AND b.checked_in_at IS NOT NULL AND b.status='booked' ORDER BY v.startsAt DESC`,member);
async function inform(member:string,message:string,slug?:string){
  await all("INSERT INTO notices(id,member_id,slug,message,created) VALUES(?,?,?,?,?)",uid(),member,slug??null,message,Date.now());
}
type Action=z.infer<typeof hubInput>;
export function mutate(a:Action,token:string|undefined,admin:boolean){
  return transaction(async()=>{
    if(a.action==="review"||a.action==="hide"){
      if(!admin)throw new RuleError("Cần quyền quản trị.");
      if(a.action==="hide"){
        await all("UPDATE discussion SET hidden=1 WHERE id=?",a.id);
        return;
      }
      if(!a.approve&&!a.note)throw new RuleError("Vui lòng nêu lý do.");
      if(a.kind==="creator"){
        const owner=await get<{member_id:string}>("UPDATE creators SET state=?,feedback=? WHERE id=? AND state='pending' RETURNING member_id",a.approve?"verified":"declined",a.note,a.key);
        if(!owner)throw new RuleError("Hồ sơ đã xử lý.");
        await inform(owner.member_id,a.approve?"Hồ sơ tổ chức đã xác minh.":"Hồ sơ cần sửa: "+a.note);
      }else{
        const p=await get<Proposal&{cover:string;member_id:string;verified:string}>("SELECT p.*,o.member_id,o.state AS verified FROM proposals p JOIN creators o ON p.creator=o.id WHERE p.slug=? AND p.state='pending'",a.key);
        if(!p)throw new RuleError("Đề xuất đã xử lý.");
        if(a.approve){
          if(p.verified!=="verified")throw new RuleError("Xác minh người tổ chức trước khi công bố.");
          await all("INSERT INTO campaigns(slug,title,description,category,location,cover,goal,status,owner,pin) VALUES(?,?,?,?,?,?,?,'active','admin',?)",p.slug,p.title,p.description,p.category,p.location,p.cover,p.goal,p.pin);
        }
        await all("UPDATE proposals SET state=?,feedback=? WHERE slug=?",a.approve?"approved":"declined",a.note,p.slug);
        await inform(p.member_id,a.approve?"Chiến dịch được duyệt: "+p.title:p.title+" · Chưa duyệt: "+a.note,a.approve?p.slug:undefined);
      }
      return;
    }
    const member=await memberId(token);
    if(!member)throw new RuleError("Vui lòng đăng nhập.");
    if(a.action==="read"){await all("UPDATE notices SET seen=1 WHERE member_id=? AND seen=0",member);return}
    if(a.action==="creator"){
      const old=await myCreator(member);
      if(old&&old.state!=="declined")throw new RuleError("Hồ sơ đã gửi.");
      await all("INSERT INTO creators(id,member_id,label,bio,proof,state) VALUES(?,?,?,?,?,'pending') ON CONFLICT(member_id) DO UPDATE SET label=excluded.label,bio=excluded.bio,proof=excluded.proof,state='pending',feedback=''",uid(),member,a.label,a.bio,a.proof);
      return;
    }
    if(a.action==="propose"){
      const owner=await myCreator(member);
      if(!owner||owner.state==="declined")throw new RuleError("Hãy gửi hồ sơ tổ chức trước.");
      if(a.revision){
        const updated=await get(`UPDATE proposals SET title=?,description=?,category=?,location=?,cover=?,goal=?,pin=?,created=?,state='pending',feedback=''
          WHERE slug=? AND creator=? AND state='declined' RETURNING slug`,
          a.title,a.description,a.category,a.location,a.cover,a.goal,a.pin??"",Date.now(),a.revision,owner.id);
        if(!updated)throw new RuleError("Chỉ được gửi lại đề xuất cần sửa của tổ chức bạn.");
        return;
      }
      await all("INSERT INTO proposals(slug,creator,title,description,category,location,cover,goal,created,state,pin) VALUES(?,?,?,?,?,?,?,?,?,'pending',?)","gs-"+uid().slice(0,16),owner.id,a.title,a.description,a.category,a.location,a.cover,a.goal,Date.now(),a.pin??"");
      return;
    }
    if(a.action==="draft"||a.action==="audit")throw new RuleError("Yêu cầu không hợp lệ.");
    const c=await campaign(a.slug);
    if(!c||c.status==="draft")throw new RuleError("Không có chiến dịch.");
    if(a.action==="follow"){
      if(a.enable)await all("INSERT INTO follows(member_id,slug,since) VALUES(?,?,?) ON CONFLICT DO NOTHING",member,a.slug,Date.now());
      else await all("DELETE FROM follows WHERE member_id=? AND slug=?",member,a.slug);
      return;
    }
    const owner=await get<{member_id:string;label:string}>("SELECT o.member_id,o.label FROM proposals p JOIN creators o ON p.creator=o.id WHERE p.slug=? AND p.state='approved'",a.slug);
    if(a.action==="setPin"){
      if(owner?.member_id!==member)throw new RuleError("Chỉ chủ chiến dịch được sửa ghim.");
      await manage("admin",a.slug,"setPin",{pin:a.pin});
      return;
    }
    if(a.action==="news"){
      if(owner?.member_id!==member)throw new RuleError("Chỉ chủ chiến dịch được đăng tin.");
      await manage("admin",a.slug,"update",{title:a.title,body:a.body,image:""});
      return;
    }
    const parent=a.parent?await get<{member_id:string}>("SELECT member_id FROM discussion WHERE id=? AND slug=? AND hidden=0 AND parent IS NULL",a.parent,a.slug):null;
    if(a.parent&&!parent)throw new RuleError("Câu hỏi không còn hiển thị.");
    const author=owner?.member_id===member?owner.label:(await get<{display_name:string}>("SELECT display_name FROM member_accounts WHERE id=?",member))!.display_name;
    await all("INSERT INTO discussion(id,slug,member_id,parent,author,body,created) VALUES(?,?,?,?,?,?,?)",uid(),a.slug,member,a.parent??null,author,a.body,Date.now());
    const recipient=parent?.member_id??owner?.member_id;
    if(recipient&&recipient!==member)await inform(recipient,parent?"Có phản hồi mới.":"Có câu hỏi mới.",a.slug);
  });
}
