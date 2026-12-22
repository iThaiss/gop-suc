import Link from "next/link";
import {all} from "../lib/db";
import {money,type Campaign} from "../lib/domain";
import type {Creator,Proposal} from "../lib/community.server";
import {Audit,Review,HubForm} from "./hub";

export async function ReviewBoard({rows}:{rows:Campaign[]}){
  const [orgs,projects,comments]=await Promise.all([
    all<Creator&{proof:string}>("SELECT id,label,bio,proof FROM creators WHERE state='pending'"),
    all<Proposal&{label:string;verified:string}>("SELECT p.*,o.label,o.state AS verified FROM proposals p JOIN creators o ON o.id=p.creator WHERE p.state='pending' ORDER BY p.created"),
    all<{id:string;body:string;slug:string;author:string}>("SELECT id,body,slug,author FROM discussion WHERE hidden=0 ORDER BY created DESC LIMIT 30")
  ]);
  const published=rows.filter(c=>c.status!=="draft");
  const received=published.reduce((sum,c)=>sum+c.received,0),spent=published.reduce((sum,c)=>sum+c.spent,0);
  return <div className="hub-admin">
    <details className="panel"><summary>Chờ duyệt · {orgs.length} hồ sơ · {projects.length} chiến dịch</summary>
      {!orgs.length&&!projects.length&&<p>Đã xử lý hết các đề xuất.</p>}
      {orgs.map(o=><article className="stack" key={o.id}><h3>{o.label}</h3><p>{o.bio}</p><p>Minh chứng: {o.proof}</p><Review kind="creator" code={o.id}/></article>)}
      {projects.map(c=><article className="stack" key={c.slug}>
        <strong>{c.label} · {c.verified==="verified"?"Đã xác minh":"Cần xác minh"}</strong><h3>{c.title}</h3>
        <p>{c.category} · {c.location} · {money(c.goal)}</p><p>{c.description}</p>{c.pin&&<p>Ghim công khai: {c.pin}</p>}<Review kind="proposal" code={c.slug}/>
      </article>)}
    </details>
    <details className="panel"><summary>Rà soát chứng từ và tiến độ</summary>
      <h3>Đã nhận {money(received)} · Đã chi {money(spent)}</h3>
      <p>Số liệu mô phỏng · Còn {money(received-spent)}</p>
      {published.map(c=><article key={c.slug} className="stack">
        <Link href={"/chien-dich/"+c.slug}>{c.title} · Mục tiêu {money(c.goal)}</Link>
        <label>Thu {money(c.received)}<progress value={c.received} max={Math.max(c.received,c.goal)}/></label>
        <label className="spent">Chi {money(c.spent)}<progress value={c.spent} max={Math.max(c.received,c.goal)}/></label>
        <Audit slug={c.slug}/>
      </article>)}
    </details>
    <details className="panel"><summary>Bình luận gần đây · {comments.length}</summary>
      {!comments.length&&<p>Chưa có bình luận.</p>}
      {comments.map(c=><article key={c.id}><Link href={"/chien-dich/"+c.slug+"#hoi-dap"}>{c.author}</Link><p>{c.body}</p><HubForm label="Ẩn nội dung" data={{action:"hide",id:c.id}}/></article>)}
    </details>
  </div>;
}
