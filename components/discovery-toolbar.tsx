"use client";

import Link from "next/link";
import {useRef} from "react";
import { useSearchParams } from "next/navigation";
import { CalendarDays, List, Map as MapIcon, Search, X, SlidersHorizontal } from "lucide-react";
import { mapRegionId, mapRegionName, mapRegionOptions } from "../lib/campaign-map";
import { discoveryHref, discoveryModes, type DiscoveryMode } from "../lib/discovery";
import { categories } from "../lib/domain";
import { agendaHref } from "../lib/volunteer-agenda";


export function DiscoveryToolbar({category,query,map,mode,sort,count}: {sort:string;count:number;category:string;query:string;map:boolean;mode:DiscoveryMode}) {
  const region=mapRegionId(useSearchParams().get("vung"));
  const base={category,query,map,mode,region,sort};
  const dialog=useRef<HTMLDialogElement>(null);
  const labels={all:"Tất cả",tien:"Góp tiền","hien-vat":"Hiện vật","tinh-nguyen":"Tình nguyện"};
  const activeFilters=Number(Boolean(category))+Number(Boolean(region))+Number(Boolean(sort));
  return <>
    <div className="browse-head">
      <h1>Chiến dịch{!map&&<small>{count}</small>}</h1>
      <form className="finder" action="/#chien-dich">
        {sort&&<input name="xep" type="hidden" value={sort}/>}
        {category&&<input type="hidden" name="nhom" value={category}/>}
        {map&&<input type="hidden" name="kieu" value="ban-do"/>}
        {mode!=="all"&&<input type="hidden" name="cach" value={mode}/>}
        {region&&<input type="hidden" name="vung" value={region}/>}
        <button aria-label="Tìm kiếm"><Search size={19}/></button>
        <input aria-label="Tìm chiến dịch" name="q" type="search" key={query} defaultValue={query} placeholder="Tìm chiến dịch…" maxLength={90}/>
      </form>
      <button className={activeFilters?"filter-open filter-active":"filter-open"} onClick={()=>dialog.current?.showModal()} aria-label="Lọc và sắp xếp"><SlidersHorizontal size={18}/><span>Bộ lọc</span>{activeFilters>0&&<b className="filter-badge">{activeFilters}</b>}</button>
      <Link className="filter-open" href={discoveryHref({...base,map:!map})} aria-label={map?"Danh sách":"Bản đồ"}>{map?<List size={18}/>:<MapIcon size={18}/>}<span>{map?"Danh sách":"Bản đồ"}</span></Link>
    </div>
    <nav className="ways" aria-label="Cách tham gia">{discoveryModes.map(option=>
      <Link key={option} href={discoveryHref({...base,mode:option})} aria-current={mode===option?"page":undefined}>{labels[option]}</Link>)}</nav>
    {(query||category||(!map&&region)||sort||mode==="tinh-nguyen")&&<div className="chosen">
      {sort&&<Link href={discoveryHref({...base,sort:""})}>{sort==="moi"?"Mới nhất":"Gần đạt mục tiêu"} <X size={14}/></Link>}
      {query&&<Link href={discoveryHref({...base,query:""})}>{query} <X size={14}/></Link>}
      {category&&<Link href={discoveryHref({...base,category:""})}>{category} <X size={14}/></Link>}
      {!map&&region&&<Link href={discoveryHref({...base,region:undefined})}>{mapRegionName(region)} <X size={14}/></Link>}
      {mode==="tinh-nguyen"&&<Link href={agendaHref(region)}><CalendarDays size={16}/> Xem lịch</Link>}
    </div>}
    <dialog className="dialog topics" ref={dialog} aria-label="Lọc và sắp xếp">
      <div className="dialog-head"><h2>Lọc và sắp xếp</h2><button className="icon" aria-label="Đóng" onClick={()=>dialog.current?.close()}><X/></button></div>
      <form key={JSON.stringify(base)} action="/#chien-dich" className="form search-options">
        {query&&<input type="hidden" name="q" value={query}/>}
        {mode!=="all"&&<input type="hidden" name="cach" value={mode}/>}
        {map&&<input type="hidden" name="kieu" value="ban-do"/>}
        <label>Chủ đề<select name="nhom" defaultValue={category}><option value="">Tất cả chủ đề</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Khu vực<select name="vung" defaultValue={region??""}><option value="">Mọi khu vực</option>{mapRegionOptions.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Sắp xếp<select name="xep" defaultValue={sort}><option value="">Mặc định</option><option value="moi">Mới nhất</option><option value="gan-du">Gần đạt mục tiêu</option></select></label>
        <div className="row"><Link href={discoveryHref({category:"",query:"",mode:"all",map})} onClick={()=>dialog.current?.close()}>Đặt lại</Link><button className="button">Áp dụng</button></div>
      </form>
    </dialog>
  </>;
}
