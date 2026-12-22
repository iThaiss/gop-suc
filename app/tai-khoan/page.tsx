import {PersonalTickets} from "../../components/personal-tickets";
import { cookies } from "next/headers";
import Link from "next/link";
import {Save} from "../../components/member-tools";
import {memberId} from "../../lib/member-account.server";
import {notes,following,awards} from "../../lib/community.server";
import {HubForm,Follow} from "../../components/hub";
import {get,campaigns} from "../../lib/db";
import {vietnamTime} from "../../lib/domain";
import { MemberPanel } from "../../components/member-panel";
import { memberSessionCookie } from "../../lib/member-account";
import { library,memberProfile } from "../../lib/member-account.server";

export const metadata={title:"Tài khoản cá nhân"};
export const dynamic="force-dynamic";

export default async function AccountPage({searchParams}:{searchParams:Promise<{luu?:string;theo?:string;hoi?:string;tao?:string}>}) {
  const token=(await cookies()).get(memberSessionCookie)?.value;
  const profile=await memberProfile(token);
  const {luu,theo,hoi,tao}=await searchParams;
  const id=await memberId(token);
  const [feed,subs,badges,google]=id?await Promise.all([notes(id),following(id),awards(id),get("SELECT 1 FROM identities WHERE member_id=? AND google_sub IS NOT NULL",id)]):[[],[],[],null];
  const back=(theo||hoi)?(await campaigns()).find(c=>c.slug===(theo||hoi)):null;
  const pending=luu?(await campaigns()).find(c=>c.slug===luu):undefined;
  const entries=profile?await library(token):[];
  const saved=entries.filter(e=>e.kind==="saved");
  const activity=entries.filter(e=>e.kind!=="saved");
  return <section className="shell account-page">
    {pending&&!saved.some(e=>e.slug===pending.slug)&&<div className="resume-save">
      <span>{profile?"Lưu chiến dịch":"Đăng nhập để lưu"}<br/><b>{pending.title}</b></span>
      {profile&&<Save slug={pending.slug} title={pending.title}/>}
      <Link href={"/chien-dich/"+pending.slug}>Quay lại</Link>
    </div>}
    {profile&&<>
      <header className="account-intro">
        <div className="account-avatar" aria-hidden="true">{Array.from(profile.display_name)[0]?.toUpperCase()}</div>
        <div><h1>{profile.display_name}</h1><span>@{profile.username}{profile.area?" · "+profile.area:""}</span></div>
        <Link href="#ho-so" className="button outline">Sửa hồ sơ</Link>
      </header>
      {back&&<div className="resume-save"><Link href={"/chien-dich/"+back.slug+(hoi?"#hoi-dap":"")}>{back.title} →</Link>{theo&&<Follow slug={back.slug} initial={subs.some(c=>c.slug===back.slug)} logged/>}</div>}
      <Link className="button" href="/tao-chien-dich">{tao?"Tiếp tục tạo chiến dịch":"Tạo và quản lý chiến dịch"}</Link>
      <PersonalTickets entries={activity.map(item=>({...item}))} attended={badges.map(b=>b.code)}/>
      <div className="private-grid">
        <section><h2>Thông báo{feed.some(n=>!n.seen)?" · "+feed.filter(n=>!n.seen).length+" mới":""}</h2>
          {feed.some(n=>!n.seen)&&<HubForm data={{action:"read"}} label="Đánh dấu đã đọc"/>}
          {!feed.length&&<p>Chưa có thông báo.</p>}
          {feed.map(n=><Link key={n.id} href={n.title?"/chien-dich/"+n.slug:"/tao-chien-dich"} className="mine"><span>{!n.seen&&"● "}{n.message}<small>{n.title} · {vietnamTime(new Date(Number(n.created)).toISOString())}</small></span></Link>)}
        </section>
        <section><h2>Đang theo dõi · {subs.length}</h2>{subs.map(c=><Link key={c.slug} href={"/chien-dich/"+c.slug} className="mine">{c.title}</Link>)}
        {!subs.length&&<Link href="/#chien-dich">Tìm chiến dịch để theo dõi →</Link>}</section>
        <section><h2>Tình nguyện · {badges.length} ca</h2>
        {badges.length?<strong>{badges.length>=5?"Bền bỉ":badges.length>=3?"Đồng hành":"Khởi đầu"}</strong>:<Link href="/lich-tinh-nguyen">Lưu phiếu khi đăng ký và điểm danh để nhận chứng nhận →</Link>}
        {badges.map(b=><Link className="mine" key={b.code} href={"/chung-nhan/"+b.code}>{b.title} · Xem chứng nhận</Link>)}</section>
        <section><h2>Đã lưu · {saved.length}</h2>
          {saved.map(c=><div className="mine" key={c.slug}>
            <Link href={"/chien-dich/"+c.slug}>{c.title}</Link><Save slug={c.slug} title={c.title}/>
          </div>)}
          {!saved.length&&<Link href="/">Tìm chiến dịch để lưu →</Link>}
        </section>
      </div>
    </>}
    <MemberPanel client={process.env.GOOGLE_CLIENT_ID} googleOnly={!!google} initial={profile} key={profile?.username??"guest"}/>
  </section>;
}
