import {cookies} from "next/headers";
import {Discussion,Follow} from "../../../components/hub";
import {memberSessionCookie} from "../../../lib/member-account";
import {memberId} from "../../../lib/member-account.server";
import {sessionCookie,sessionRole} from "../../../lib/session";
import {threads,hostFor,following} from "../../../lib/community.server";
import {Save} from "../../../components/member-tools";
import {sandbox} from "../../../lib/sepay.server";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Package } from "lucide-react";
import { Give, GiveActions, GiveNeedButton, Share } from "../../../components/client";
import { VolunteerShifts } from "../../../components/volunteer";
import { HandoffPoint } from "../../../components/handoff-point";
import { campaign, expenses, needs, publicGifts, updates, volunteerShifts } from "../../../lib/db";
import { expensePhotoPath, MAX_DEMO_CASH, money, needSharePath, picture, publicRowId, shiftSharePath, updateDate, updatePicture } from "../../../lib/domain";
import { regionForLocation } from "../../../lib/campaign-map";

export const dynamic = "force-dynamic";
type Props={params:Promise<{slug:string}>;searchParams:Promise<{mon?:string;soLuong?:string;gop?:string;soTien?:string;ca?:string;nhuCau?:string;xemCa?:string;tu?:string}>};
export async function generateMetadata({params,searchParams}:Props):Promise<Metadata> {
  const c=await campaign((await params).slug);
  if (!c || c.status==="draft") return {};
  const url=`/chien-dich/${c.slug}`;
  const shared=await searchParams;
  const needId=publicRowId(shared.nhuCau),shiftId=publicRowId(shared.xemCa);
  const item=needId?(await needs(c.slug)).find(need=>need.id===needId):undefined;
  const shift=shiftId?(await volunteerShifts(c.slug)).find(candidate=>candidate.id===shiftId):undefined;
  const title=item?`${item.name} · ${c.title}`:shift?`${shift.title} · ${c.title}`:c.title;
  const description=item?"Xem số lượng hiện vật đang còn nhận và hướng dẫn bàn giao mới nhất trên Góp Sức.":shift?"Xem lịch và số chỗ còn trống của ca tình nguyện trên Góp Sức.":c.description;
  const shareUrl=item?needSharePath(c.slug,item.id):shift?shiftSharePath(c.slug,shift.id):url;
  return {title,description,alternates:{canonical:url},openGraph:{title,description,url:shareUrl.split("#")[0],images:[{url:picture(c.cover,c.slug),alt:c.title}]}};
}
export default async function CampaignPage({params,searchParams}:Props) {
  const c=await campaign((await params).slug);
  if (!c || c.status==="draft") notFound();
  const {mon,soLuong,gop,soTien,ca,nhuCau,xemCa,tu}=await searchParams;
  const initialCash=gop==="tien" ? typeof soTien==="string" && /^[1-9]\d{3,9}$/.test(soTien) && Number(soTien)<=MAX_DEMO_CASH ? Number(soTien) : null : undefined;
  const initialShift=publicRowId(ca),sharedShift=publicRowId(xemCa),sharedNeed=publicRowId(nhuCau),initialNeed=publicRowId(mon);
  const [items,posts,bills,gifts,allShifts]=await Promise.all([needs(c.slug),updates(c.slug),expenses(c.slug),publicGifts(c.slug),volunteerShifts(c.slug)]);
  const jar=await cookies();
  const member=await memberId(jar.get(memberSessionCookie)?.value);
  const [comments,host,watch,staff]=await Promise.all([threads(c.slug),hostFor(c.slug),member?following(member):[],sessionRole(jar.get(sessionCookie)?.value)]);
  const now=Date.now();
  const shifts=allShifts.filter(shift=>Date.parse(shift.startsAt)>now||shift.id===sharedShift)
    .map(({id,slug,title,location,startsAt,capacity,reserved})=>({id,slug,title,location,startsAt,capacity,reserved}));
  const percent=Math.min(100,Math.floor(c.received/c.goal*100));
  const region=regionForLocation(c.location);
  return <Give campaign={{slug:c.slug,title:c.title,status:c.status}} needs={items.map(item=>({...item}))}
    initialCash={initialCash} allowTest={Boolean(sandbox())}
    initialNeed={initialNeed}
    initialAmount={typeof soLuong==="string" && /^[1-9]\d{0,5}$/.test(soLuong) ? Number(soLuong) : undefined}>
    <div className="shell detail"><Link href={tu==="lich"||initialShift!==undefined?"/lich-tinh-nguyen":"/#chien-dich"} className="back">{tu==="lich"||initialShift!==undefined?"← Lịch tình nguyện":"← Khám phá"}</Link>
    <div className="detail-hero">
      <div className="detail-photo"><Save slug={c.slug} title={c.title}/><Image src={picture(c.cover,c.slug)} alt="Ảnh minh họa chiến dịch" fill sizes="(max-width: 880px) 100vw, 58vw" preload/></div>
      <section className="detail-summary" id="gop"><div className="meta"><span>{c.category}</span>{(region||c.pin)?<Link className="campaign-location-link" href={region?"/?kieu=ban-do&vung="+region.id+"#chien-dich":"/?kieu=ban-do&q="+encodeURIComponent(c.location)+"#chien-dich"}><MapPin size={15} aria-hidden="true"/>{c.location}</Link>:<span><MapPin size={15} aria-hidden="true"/>{c.location}</span>}</div>
        <h1>{c.title}</h1>
        <div className="row">{host&&<Link href={"/to-chuc/"+host.id}>{host.label} {host.state==="verified"?"✓":""}</Link>}
        <Follow key={c.slug} slug={c.slug} logged={!!member} initial={watch.some(w=>w.slug===c.slug)}/></div><p>{c.description}</p>
        <div className="funded"><strong>{money(c.received)}</strong><span>đã góp / {money(c.goal)}</span></div>
        <div className="detail-progress"><progress aria-label="Tiến độ tiền đã nhận" value={Math.min(c.received,c.goal)} max={c.goal}/><b>{percent}%</b></div>
        {c.status==="closed" && <p>Chiến dịch đã kết thúc.</p>}
        <GiveActions/>
      </section>
    </div>
    <nav className="detail-jumps" aria-label="Các mục của chiến dịch">{items.length>0&&<a href="#hien-vat">Hiện vật</a>}{shifts.length>0&&<a href="#tinh-nguyen">Tình nguyện</a>}{posts.length>0&&<a href="#nhat-ky">Nhật ký</a>}<a href="#thu-chi">Thu chi</a><a href="#hoi-dap">Hỏi đáp</a><Link href={`/chien-dich/${c.slug}/ket-qua`}>Kết quả chiến dịch</Link></nav>
    <div className="detail-body">
      <div>
        <section className="panel" id="hien-vat" hidden={!items.length}><h2>Hiện vật</h2>
          {(sharedNeed??initialNeed)!==undefined&&!items.some(item=>item.id===(sharedNeed??initialNeed))&&<p className="assistant-note">Không tìm thấy nhu cầu trong liên kết đã chia sẻ.</p>}{items.map(n=>{
          const remaining=Math.max(0,n.target-n.received-n.pledged);
          return <article key={n.id} id={`mon-${n.id}`} className="need">
            <div><Package size={20}/><h3>{n.name}</h3></div>
            <div className="need-progress" aria-hidden="true"><span style={{width:`${n.received/n.target*100}%`}}/><span style={{width:`${n.pledged/n.target*100}%`}}/></div>
            <ul className="need-progress-labels"><li><strong>{n.received}/{n.target} {n.unit}</strong> đã nhận</li><li><strong>{n.pledged} {n.unit}</strong> đã hẹn</li><li><strong>{c.status==="active"?`${remaining} ${n.unit}`:""}</strong> {c.status==="active"?"còn nhận hẹn":"Đã ngừng nhận hẹn"}</li></ul>
            {c.status==="active"&&<HandoffPoint point={n} fallback={n.handoff}/>}
            {c.status==="active"&&remaining>0?<div className="row need-public-actions"><GiveNeedButton id={n.id} name={n.name}/><Share path={needSharePath(c.slug,n.id)} title={`${n.name} · ${c.title}`} label="Chia sẻ nhu cầu"/></div>:<p className="need-unavailable">{c.status==="active"?"Đã đủ số lượng đăng ký cho nhu cầu này.":"Nhu cầu này không còn nhận hẹn."}</p>}
          </article>;
        })}{!items.length && <p>Chiến dịch chưa công bố nhu cầu hiện vật.</p>}</section>
        {(shifts.length>0||initialShift!==undefined||sharedShift!==undefined) && <VolunteerShifts items={shifts} open={c.status==="active"} initialShift={initialShift} sharedShift={sharedShift} now={now} campaignTitle={c.title}/>}
        <section className="panel" id="nhat-ky" hidden={!posts.length}><h2>Nhật ký</h2>{posts.length>0 ? <ol className="post-timeline">{posts.map(post=>{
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
        <section className="panel" id="thu-chi"><h2>Thu chi</h2><dl className="ledger"><div><dt>Đã nhận</dt><dd>{money(c.received)}</dd></div><div><dt>Đã chi</dt><dd>{money(c.spent)}</dd></div><div><dt>Còn lại</dt><dd>{money(c.received-c.spent)}</dd></div></dl>
          {bills.map(b=><details className="expense-detail" key={b.id}><summary>{b.title} · {money(b.amount)}</summary>
            <time dateTime={b.created.replace(" ","T")+"Z"}>{updateDate(b.created)}</time><p>{b.evidence}</p>
            {b.photo_sha&&<div className="expense-proof"><a href={expensePhotoPath(c.slug,b.id)} target="_blank" rel="noreferrer" aria-label={`Mở ảnh chứng từ: ${b.title}`}>
              <Image src={expensePhotoPath(c.slug,b.id)} unoptimized width={1280} height={1280} alt={`Ảnh chứng từ: ${b.title}`}/><span>Mở ảnh chứng từ</span>
            </a><small>Mã nhận diện tệp ảnh (SHA-256)</small><code>{b.photo_sha}</code></div>}
          </details>)}{!bills.length && <p>Chưa có khoản chi công bố.</p>}
        </section>
        <section className="panel" hidden={!gifts.length}><h2>Đóng góp mới</h2>{gifts.map((g,i)=><article className="contributor" key={i}><div><b>{g.name}</b><strong>{money(g.amount)}</strong></div>{g.note&&<p>{g.note}</p>}</article>)}</section>
        <Discussion slug={c.slug} items={comments.map(c=>({...c}))} admin={staff==="admin"} logged={!!member}/>
      </aside>
    </div>
  </div></Give>;
}
