import Link from "next/link";
import {notFound} from "next/navigation";
import {get,all} from "../../../lib/db";
import type {Creator} from "../../../lib/community.server";

export default async function Organizer({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  const owner=await get<Creator>("SELECT id,label,bio,state FROM creators WHERE id=? AND state='verified'",id);
  if(!owner)notFound();
  const list=await all<{slug:string;title:string;status:string}>("SELECT c.slug,c.title,c.status FROM campaigns c JOIN proposals p ON c.slug=p.slug WHERE p.creator=? AND p.state='approved' AND c.status!='draft'",id);
  return <section className="shell narrow stack"><Link href="/">← Khám phá</Link><h1>{owner.label}</h1>
    <strong>✓ Hồ sơ được quản trị viên xác minh · Bản thử nghiệm</strong><p>{owner.bio}</p>
    <h2>Chiến dịch · {list.length}</h2>
    {list.map(c=><Link key={c.slug} className="mine" href={"/chien-dich/"+c.slug}>{c.title}<small>{c.status==="active"?"Đang nhận":"Đã kết thúc"}</small></Link>)}
  </section>
}
