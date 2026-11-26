import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Package } from "lucide-react";
import { Give, GiveActions, GiveNeedButton, Share } from "../../../components/client";
import { VolunteerShifts } from "../../../components/volunteer";
import { campaign, expenses, needs, publicGifts, updates, volunteerShifts } from "../../../lib/db";
import { expensePhotoPath, money, picture, updateDate, updatePicture } from "../../../lib/domain";
import { regionForLocation } from "../../../lib/campaign-map";

export const dynamic = "force-dynamic";
type Props={params:Promise<{slug:string}>;searchParams:Promise<{mon?:string;soLuong?:string;gop?:string;soTien?:string;ca?:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata> {
  const c=await campaign((await params).slug);
  if (!c || c.status==="draft") return {};
  const url=`/chien-dich/${c.slug}`;
  return {title:c.title,description:c.description,alternates:{canonical:url},openGraph:{title:c.title,description:c.description,url,images:[{url:picture(c.cover),alt:c.title}]}};
}
export default async function CampaignPage({params,searchParams}:Props) {
  const c=await campaign((await params).slug);
  if (!c || c.status==="draft") notFound();
  const {mon,soLuong,gop,soTien,ca}=await searchParams;
  const initialCash=gop==="tien" ? typeof soTien==="string" && /^[1-9]\d{3,9}$/.test(soTien) && Number(soTien)<=1_000_000_000 ? Number(soTien) : null : undefined;
  const initialShift=typeof ca==="string"&&/^[1-9]\d{0,9}$/.test(ca)?Number(ca):undefined;
  const [items,posts,bills,gifts,allShifts]=await Promise.all([needs(c.slug),updates(c.slug),expenses(c.slug),publicGifts(c.slug),volunteerShifts(c.slug)]);
  const shifts=allShifts.filter(shift=>Date.parse(shift.startsAt)>Date.now());
  const percent=Math.min(100,Math.floor(c.received/c.goal*100));
  const region=regionForLocation(c.location);
  return <Give campaign={{slug:c.slug,title:c.title,status:c.status}} needs={items.map(item=>({...item}))}
    initialCash={initialCash}
    initialNeed={typeof mon==="string" && /^[1-9]\d{0,14}$/.test(mon) ? Number(mon) : undefined}
    initialAmount={typeof soLuong==="string" && /^[1-9]\d{0,5}$/.test(soLuong) ? Number(soLuong) : undefined}>
    <div className="shell detail"><Link href="/#chien-dich" className="back">Tất cả chiến dịch</Link>
    <div className="detail-hero">
      <div className="detail-photo"><Image src={picture(c.cover)} alt="Ảnh minh họa chiến dịch" fill sizes="(max-width: 880px) 100vw, 58vw" preload/></div>
      <section className="detail-summary" id="gop"><div className="meta"><span>{c.category}</span>{region?<Link className="campaign-location-link" href={`/?kieu=ban-do&vung=${region.id}#chien-dich`}><MapPin size={15} aria-hidden="true"/>{c.location} · Xem bản đồ</Link>:<span><MapPin size={15} aria-hidden="true"/>{c.location}</span>}</div>
        <h1>{c.title}</h1><p>{c.description}</p>
        <div className="funded"><strong>{money(c.received)}</strong><span>đã góp / {money(c.goal)}</span></div>
        <div className="detail-progress"><progress aria-label="Tiến độ tiền đã nhận" value={Math.min(c.received,c.goal)} max={c.goal}/><b>{percent}%</b></div>
        <small>Chiến dịch và giao dịch mô phỏng</small>
        {c.status==="closed" && <p>Chiến dịch đã kết thúc.</p>}
        <GiveActions/>
      </section>
    </div>
    <nav className="detail-jumps" aria-label="Các mục của chiến dịch"><a href="#hien-vat">Hiện vật</a>{shifts.length>0&&<a href="#tinh-nguyen">Tình nguyện</a>}<a href="#nhat-ky">Nhật ký</a><a href="#thu-chi">Thu chi</a></nav>
    <div className="detail-body">
      <div>
        <section className="panel" id="hien-vat"><h2>Hiện vật đang cần</h2>{items.map(n=>{
          const remaining=Math.max(0,n.target-n.received-n.pledged);
          return <article key={n.id} className="need">
            <div><Package size={20}/><h3>{n.name}</h3></div>
            <div className="need-progress" aria-hidden="true"><span style={{width:`${n.received/n.target*100}%`}}/><span style={{width:`${n.pledged/n.target*100}%`}}/></div>
            <ul className="need-progress-labels"><li><strong>{n.received}/{n.target} {n.unit}</strong> đã nhận</li><li><strong>{n.pledged} {n.unit}</strong> đã hẹn</li><li><strong>{remaining} {n.unit}</strong> còn nhận hẹn</li></ul>
            <div className="need-details"><small>{n.handoff}</small><GiveNeedButton id={n.id} name={n.name}/></div>
          </article>;
        })}{!items.length && <p>Chiến dịch chưa công bố nhu cầu hiện vật.</p>}</section>
        {(shifts.length>0||initialShift!==undefined) && <VolunteerShifts items={shifts.map(shift=>({...shift}))} open={c.status==="active"} initialShift={initialShift}/>}
        <section className="panel" id="nhat-ky"><h2>Nhật ký và ảnh bàn giao</h2>{posts.length>0 ? <ol className="post-timeline">{posts.map(post=>{
          const photo=updatePicture(post);
          const path=`/chien-dich/${c.slug}/cap-nhat/${post.id}`;
          return <li className="post" key={post.id} id={`cap-nhat-${post.id}`}>
            <time dateTime={post.created.replace(" ","T")+"Z"}>{updateDate(post.created)}</time>
            <h3><Link href={path}>{post.title}</Link></h3>
            {photo && <div className="post-photo"><Image src={photo} alt={post.hasPhoto?`Ảnh bàn giao: ${post.title}`:"Ảnh minh họa cập nhật"} fill sizes="(max-width: 760px) 100vw, 55vw"/></div>}
            <p>{post.body}</p><Share path={path} title={post.title}/>
          </li>;
        })}</ol> : <p>Chưa có cập nhật từ ban tổ chức.</p>}</section>
      </div>
      <aside>
        <section className="panel" id="thu-chi"><h2>Thu chi công khai</h2><dl className="ledger"><div><dt>Đã nhận</dt><dd>{money(c.received)}</dd></div><div><dt>Đã chi</dt><dd>{money(c.spent)}</dd></div><div><dt>Còn lại</dt><dd>{money(c.received-c.spent)}</dd></div></dl>
          {bills.map(b=><details className="expense-detail" key={b.id}><summary>{b.title} · {money(b.amount)}</summary>
            <time dateTime={b.created.replace(" ","T")+"Z"}>{updateDate(b.created)}</time><p>{b.evidence}</p>
            {b.photo_sha&&<div className="expense-proof"><a href={expensePhotoPath(c.slug,b.id)} target="_blank" rel="noreferrer" aria-label={`Mở ảnh chứng từ: ${b.title}`}>
              <Image src={expensePhotoPath(c.slug,b.id)} unoptimized width={1280} height={1280} alt={`Ảnh chứng từ: ${b.title}`}/><span>Mở ảnh chứng từ</span>
            </a><small>Mã nhận diện tệp ảnh (SHA-256)</small><code>{b.photo_sha}</code></div>}
          </details>)}{!bills.length && <p>Chưa có khoản chi công bố.</p>}
        </section>
        <section className="panel"><h2>Ủng hộ gần đây</h2>{gifts.map((g,i)=><article className="contributor" key={i}><div><b>{g.name}</b><strong>{money(g.amount)}</strong></div>{g.note&&<p>{g.note}</p>}</article>)}</section>
      </aside>
    </div>
  </div></Give>;
}
