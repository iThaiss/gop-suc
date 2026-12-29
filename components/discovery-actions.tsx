import Link from "next/link";
import { CalendarDays, Heart, Package } from "lucide-react";
import { vietnamTime } from "../lib/domain";
import type { DiscoveryMode, DiscoveryOffers } from "../lib/discovery";

export function DiscoveryActions({slug,offers,mode}: {slug:string;offers:DiscoveryOffers;mode:DiscoveryMode}) {
  const path=`/chien-dich/${slug}`;
  if(mode==="hien-vat"&&offers.goods.length) return <div className="discovery-actions discovery-action-rows" aria-label="Hiện vật còn nhận">
    {offers.goods.slice(0,2).map(item=><Link key={item.id} href={`${path}?mon=${item.id}#gop`} aria-label={`Góp ${item.name}; còn nhận ${item.remaining} ${item.unit}`}>
      <Package size={17} aria-hidden="true"/><span><strong>{item.name}</strong><small>Còn nhận {item.remaining} {item.unit}</small></span></Link>)}
    {offers.goods.length>2&&<Link href={`${path}#hien-vat`}>Xem cả {offers.goods.length} nhu cầu</Link>}
  </div>;
  if(mode==="tinh-nguyen"&&offers.shifts.length) return <div className="discovery-actions discovery-action-rows" aria-label="Ca tình nguyện còn chỗ">
    {offers.shifts.slice(0,2).map(shift=><Link key={shift.id} href={`${path}?ca=${shift.id}#tinh-nguyen`} aria-label={`Chọn ca ${shift.title}; còn ${shift.remaining} chỗ`}>
      <CalendarDays size={17} aria-hidden="true"/><span><strong>{shift.title}</strong><small>{vietnamTime(shift.startsAt)} · Còn {shift.remaining} chỗ</small></span></Link>)}
    {offers.shifts.length>2&&<Link href={`${path}#tinh-nguyen`}>Xem cả {offers.shifts.length} ca còn chỗ</Link>}
  </div>;
  if(!offers.cash&&!offers.goods.length&&!offers.shifts.length) return null;
  return <div className="discovery-actions" aria-label="Thao tác góp nhanh">
    {offers.cash&&(mode==="all"||mode==="tien")&&<Link href={`${path}?gop=tien#gop`}><Heart size={15} aria-hidden="true"/> Góp tiền mô phỏng</Link>}
    {mode==="all"&&offers.goods.length>0&&<Link href={offers.goods.length===1?`${path}?mon=${offers.goods[0].id}#gop`:`${path}#hien-vat`}><Package size={15} aria-hidden="true"/> {offers.goods.length} nhu cầu</Link>}
    {mode==="all"&&offers.shifts.length>0&&<Link href={offers.shifts.length===1?`${path}?ca=${offers.shifts[0].id}#tinh-nguyen`:`${path}#tinh-nguyen`}><CalendarDays size={15} aria-hidden="true"/> {offers.shifts.length} ca còn chỗ</Link>}
  </div>;
}
