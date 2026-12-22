import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, ClipboardCheck, PackageCheck, Wallet } from "lucide-react";
import { Share } from "../../../../components/client";
import { campaign, goodsDeliveries, needs, volunteerShifts } from "../../../../lib/db";
import { money, picture, updateDate } from "../../../../lib/domain";

export const dynamic="force-dynamic";
type Props={params:Promise<{slug:string}>;searchParams:Promise<{trang?:string}>};
const pageSize=12;

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const current=await campaign((await params).slug);
  if(!current||current.status==="draft") return {};
  const title=`Kết quả · ${current.title}`;
  const url=`/chien-dich/${current.slug}/ket-qua`;
  return {title,alternates:{canonical:url},openGraph:{title,url,description:"Xem số đã nhận, đã bàn giao và thu chi công khai của chiến dịch mô phỏng.",images:[picture(current.cover,current.slug)]}};
}

export default async function CampaignResults({params,searchParams}:Props) {
  const current=await campaign((await params).slug);
  if(!current||current.status==="draft") notFound();
  const path=`/chien-dich/${current.slug}`,resultPath=`${path}/ket-qua`;
  const pageParam=(await searchParams).trang;
  const page=typeof pageParam==="string"&&/^[1-9]\d{0,3}$/.test(pageParam)?Number(pageParam):1;
  const [items,deliveries,shifts]=await Promise.all([needs(current.slug),goodsDeliveries(current.slug,pageSize+1,(page-1)*pageSize),volunteerShifts(current.slug)]);
  const visible=deliveries.slice(0,pageSize);
  return <div className="shell result-page">
    <Link href={path} className="back">Về chiến dịch</Link>
    <header className="result-header panel"><div><span className="demo-label">{current.status==="closed"?"Đã kết thúc":"Đang nhận góp"} · Số liệu mô phỏng</span><h1>Kết quả chiến dịch</h1><p>{current.title}</p></div><Share path={resultPath} title={`Kết quả · ${current.title}`} label="Chia sẻ kết quả"/></header>
    <div className="result-grid">
      <section className="panel" aria-labelledby="result-goods"><h2 id="result-goods"><PackageCheck size={24} aria-hidden="true"/> Hiện vật</h2>
        <p>Đã hẹn là đang chờ giao cho ban tổ chức. Đã nhận là số ban tổ chức kiểm đếm. Đã bàn giao là số được ghi nhận đã chuyển tới nơi thụ hưởng.</p>
        {items.length?<ul className="result-items">{items.map(item=><li key={item.id}><h3>{item.name} <small>({item.unit})</small></h3><dl className="ledger">
          <div><dt>Đang hẹn</dt><dd>{item.pledged}</dd></div><div><dt>Đã nhận</dt><dd>{item.received}</dd></div><div><dt>Đã bàn giao</dt><dd>{item.delivered??0}</dd></div>
        </dl></li>)}</ul>:<p>Chiến dịch không có nhu cầu hiện vật.</p>}
      </section>
      <div className="result-side">
        <section className="panel" aria-labelledby="result-money"><h2 id="result-money"><Wallet size={24} aria-hidden="true"/> Tiền mô phỏng</h2>
          <dl className="ledger result-money"><div><dt>Đã ghi nhận</dt><dd>{money(current.received)}</dd></div><div><dt>Đã chi</dt><dd>{money(current.spent)}</dd></div><div><dt>Còn lại</dt><dd>{money(current.received-current.spent)}</dd></div></dl>
          <Link href={`${path}#thu-chi`}>Xem sổ thu chi và chứng từ <ArrowUpRight size={16} aria-hidden="true"/></Link>
        </section>
        <section className="panel" aria-labelledby="result-volunteer"><h2 id="result-volunteer"><ClipboardCheck size={24} aria-hidden="true"/> Tình nguyện</h2>
          <dl className="ledger"><div><dt>Lượt giữ chỗ chưa hủy</dt><dd>{shifts.reduce((sum,shift)=>sum+shift.reserved,0)}</dd></div><div><dt>Lượt đã điểm danh</dt><dd>{shifts.reduce((sum,shift)=>sum+(shift.attended??0),0)}</dd></div></dl>
          <p>Tính theo lượt ca, không phải số người duy nhất.</p>
        </section>
      </div>
    </div>
    <section className="panel result-timeline" aria-labelledby="result-milestones"><h2 id="result-milestones">Các đợt bàn giao</h2>
      {!visible.length?<p>{page>1?"Không có đợt bàn giao ở trang này.":"Ban tổ chức chưa công bố đợt bàn giao. Số đã nhận không tự được tính là đã bàn giao."}</p>:<ol className="post-timeline">{visible.map(delivery=><li key={delivery.id} className="post">
        <time dateTime={delivery.delivery_day}>{updateDate(`${delivery.delivery_day} 00:00:00`)}</time><h3>{delivery.title}</h3><p>{delivery.quantity} {delivery.unit} · {delivery.name}</p>
        {delivery.update_id&&<Link href={`${path}/cap-nhat/${delivery.update_id}`}>Xem bài cập nhật minh chứng <ArrowUpRight size={16} aria-hidden="true"/></Link>}
      </li>)}</ol>}
      {(page>1||deliveries.length>pageSize)&&<nav className="filters" aria-label="Các trang bàn giao">{page>1&&<Link href={`${resultPath}${page>2?`?trang=${page-1}`:""}#result-milestones`}>Trang trước</Link>}<span>Trang {page}</span>{deliveries.length>pageSize&&<Link href={`${resultPath}?trang=${page+1}#result-milestones`}>Trang sau</Link>}</nav>}
      <Link href={`${path}#nhat-ky`}>Xem nhật ký chiến dịch <ArrowUpRight size={16} aria-hidden="true"/></Link>
    </section>
  </div>;
}
