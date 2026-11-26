"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarDays, Heart, List, Map as MapIcon, Package, Search, X } from "lucide-react";
import { mapRegionId, mapRegionName } from "../lib/campaign-map";
import { discoveryHref, discoveryLabels, discoveryModes, type DiscoveryMode } from "../lib/discovery";
import { categories } from "../lib/domain";
import { agendaHref } from "../lib/volunteer-agenda";

const modeIcons={all:null,tien:Heart,"hien-vat":Package,"tinh-nguyen":CalendarDays};

export function DiscoveryToolbar({category,query,map,mode}: {category:string;query:string;map:boolean;mode:DiscoveryMode}) {
  const region=mapRegionId(useSearchParams().get("vung"));
  const base={category,query,map,mode,region};
  return <>
    <div className="section-head">
      <div><h2>Tìm chiến dịch</h2><p>Chọn một việc bạn muốn góp sức.</p></div>
      <form className="campaign-search" action="/#chien-dich">
        {category&&<input type="hidden" name="nhom" value={category}/>}
        {map&&<input type="hidden" name="kieu" value="ban-do"/>}
        {mode!=="all"&&<input type="hidden" name="cach" value={mode}/>}
        {region&&<input type="hidden" name="vung" value={region}/>}
        <input aria-label="Tên chiến dịch hoặc khu vực" name="q" type="search" defaultValue={query} key={query} placeholder="Tên chiến dịch hoặc khu vực" maxLength={90}/>
        <button className="icon" type="submit" aria-label="Tìm chiến dịch"><Search size={19}/></button>
      </form>
    </div>
    <div className="discovery-toolbar">
      <nav className="filters discovery-filters" aria-label="Lọc theo chủ đề">{["",...categories].map(c=><Link key={c} href={discoveryHref({...base,category:c})} aria-current={category===c?"true":undefined}>{c||"Tất cả chủ đề"}</Link>)}</nav>
      <nav className="discovery-view" aria-label="Cách hiển thị chiến dịch">
        <Link href={discoveryHref({...base, map:false})} aria-current={!map?"page":undefined}><List size={17} aria-hidden="true"/> Danh sách</Link>
        <Link href={discoveryHref({...base, map:true})} aria-current={map?"page":undefined}><MapIcon size={17} aria-hidden="true"/> Bản đồ</Link>
      </nav>
    </div>
    <div className="discovery-mode-row">
      <nav className="filters discovery-modes" aria-label="Lọc theo cách góp">{discoveryModes.map(option=>{
        const Icon=modeIcons[option];
        return <Link key={option} href={discoveryHref({...base,mode:option})} aria-current={mode===option?"true":undefined}>{Icon&&<Icon size={16} aria-hidden="true"/>}{discoveryLabels[option]}</Link>
      })}</nav>
      {region&&<Link className="discovery-region-clear" href={discoveryHref({...base,region:undefined})} aria-label={`Bỏ lọc khu vực ${mapRegionName(region)}`}><X size={15} aria-hidden="true"/>{mapRegionName(region)}</Link>}
      {mode==="tinh-nguyen"&&<Link className="discovery-calendar-link" href={agendaHref(region)}><CalendarDays size={17} aria-hidden="true"/> Lịch theo ngày</Link>}
    </div>
  </>;
}
