"use client";

import {CampaignPins} from "./campaign-pins";
import Image from "next/image";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {ArrowUpRight, MapPin} from "lucide-react";
import {mapCampaigns,mapRegionId,mapRegionName,type MapCampaign,type MapRegionId} from "../lib/campaign-map";
import {acceptsDiscoveryMode,type DiscoveryMode,type DiscoveryOffers} from "../lib/discovery";
import {DiscoveryActions} from "./discovery-actions";

type MapEntry=MapCampaign&{offers:DiscoveryOffers;photo:string;received:number};

export function CampaignMap({campaigns,mode}:{campaigns:MapEntry[];mode:DiscoveryMode}){
  const selected=mapRegionId(useSearchParams().get("vung"));
  const matches=campaigns.filter(c=>acceptsDiscoveryMode(c.offers,mode));
  const {groups,unmapped}=mapCampaigns(matches);
  const shown=selected?groups.find(g=>g.id===selected)?.items??[]:matches;
  const region=selected?mapRegionName(selected):"Miền Trung";
  function select(id?:MapRegionId){
    const next=new URL(window.location.href);
    if(id)next.searchParams.set("vung",id);
    else next.searchParams.delete("vung");
    window.history.replaceState(null,"",next.pathname+next.search+next.hash);
  }
  return <section className="atlas" aria-label="Khám phá theo khu vực">
    <div className="atlas-tabs" role="group" aria-label="Lọc khu vực">
      <button aria-pressed={!selected} onClick={()=>select()}>Tất cả <b>{matches.length}</b></button>
      {groups.map(g=><button key={g.id} aria-pressed={selected===g.id} onClick={()=>select(g.id)}>{g.name} <b>{g.items.length}</b></button>)}
    </div>
    <div className="atlas-grid">
      <div className="atlas-map">
        <CampaignPins items={shown}/>
        <div className="atlas-note"><MapPin size={15}/>{shown.some(c=>c.pin_demo)?"Có ghim minh họa, không dùng để chỉ đường.":"Vị trí chiến dịch có thể khác điểm bàn giao."}</div>
      </div>
      <aside className="atlas-side">
        <h2 role="status">{selected?region:"Chiến dịch phù hợp"} <small>({shown.length})</small></h2>
        {!shown.length&&<p>Chưa có chiến dịch phù hợp. Thử chọn khu vực khác nhé.</p>}
        <ul key={selected??"all"}>{shown.map(item=><li key={item.slug}>
          <Link href={"/chien-dich/"+item.slug} className="atlas-link">
            <Image src={item.photo} width={82} height={76} alt=""/>
            <span><small><MapPin size={14}/>{item.location} · {item.category}</small>
              <strong>{item.title}</strong>{item.status==="closed"&&<small>Đã kết thúc</small>}</span>
            <ArrowUpRight size={19}/>
          </Link>
          <DiscoveryActions slug={item.slug} offers={item.offers} mode={mode}/>
        </li>)}</ul>
        {!selected&&unmapped.length>0&&<small>Danh sách gồm {unmapped.length} chiến dịch ngoài các vùng trên bản đồ.</small>}
      </aside>
    </div>
  </section>;
}
