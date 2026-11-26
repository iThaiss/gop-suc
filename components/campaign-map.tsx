"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUpRight, MapPin, Minus, Plus, RotateCcw } from "lucide-react";
import { initialMapView, mapCampaigns, mapFrame, mapLand, mapRegionId, mapRegionName, mapView, type MapCampaign, type MapRegionId } from "../lib/campaign-map";
import { acceptsDiscoveryMode, type DiscoveryMode, type DiscoveryOffers } from "../lib/discovery";
import { DiscoveryActions } from "./discovery-actions";

type MapEntry=MapCampaign&{offers:DiscoveryOffers};

export function CampaignMap({campaigns,mode}: {campaigns:MapEntry[];mode:DiscoveryMode}) {
  const selected=mapRegionId(useSearchParams().get("vung"));
  const regionName=selected?mapRegionName(selected):null;
  const matches=(item:MapEntry)=>acceptsDiscoveryMode(item.offers,mode);
  const indexed=mapCampaigns(campaigns);
  const groups=indexed.groups.map(group=>({...group,items:group.items.filter(matches)}));
  const unmapped=selected?[]:indexed.unmapped.filter(matches);
  const [view,setView]=useState(initialMapView);
  const selectedGroup=groups.find(region=>region.id===selected);
  const shown=selected?selectedGroup?.items??[]:groups.flatMap(region=>region.items);
  const bounds=mapFrame(view);
  const grid=useId(),hint=useId();
  const resultRef=useRef<HTMLParagraphElement>(null);
  const resultId=useId();
  const drag=useRef<{x:number;y:number}|null>(null);
  function select(id:MapRegionId|null) {
    const next=new URL(window.location.href);
    if(id&&id!==selected) next.searchParams.set("vung",id);
    else next.searchParams.delete("vung");
    window.history.replaceState(null,"",next.pathname+next.search+next.hash);
    if(!id||id===selected) {setView(initialMapView);return;}
    const point=groups.find(group=>group.id===id);
    if(point) setView(current=>mapView(current.zoom,point.x,point.y));
  }
  function zoom(delta:number) {
    setView(current=>mapView(Math.round((current.zoom+delta)*10)/10,current.x,current.y));
  }
  function renderCampaign(item:MapEntry) {
    return <li key={item.slug}><Link href={`/chien-dich/${item.slug}`}>
      <span><small>{item.category} · {item.status==="closed"?"Đã kết thúc":"Đang nhận góp"}</small><strong>{item.title}</strong></span>
      <ArrowUpRight size={18} aria-hidden="true"/>
    </Link><DiscoveryActions slug={item.slug} offers={item.offers} mode={mode}/></li>;
  }

  if(!groups.length) return <div className="campaign-map-empty panel">
    <h3>Chưa có điểm trên bản đồ</h3>
    <p>{unmapped.length?"Các chiến dịch dưới đây vẫn xem được dù chưa có vị trí tham chiếu.":"Chưa có chiến dịch phù hợp với các bộ lọc hiện tại."}</p>
    <ul className="map-campaign-links">{unmapped.map(renderCampaign)}</ul>
  </div>;
  return <div className="campaign-map">
    <div className="map-canvas">
      <div className="map-surface" role="group" tabIndex={view.zoom>1?0:undefined} aria-label={view.zoom>1?"Khung bản đồ: dùng phím mũi tên để di chuyển":"Bản đồ khu vực chiến dịch"} data-zoom={view.zoom} aria-describedby={hint}
        onKeyDown={event=>{
          if(event.target!==event.currentTarget||view.zoom===1) return;
          const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
          if(!delta) return;
          event.preventDefault();
          setView(current=>mapView(current.zoom,current.x+delta[0]*55/current.zoom,current.y+delta[1]*55/current.zoom));
        }}
        onPointerDown={event=>{
          if(view.zoom===1||event.pointerType==="touch"||event.button!==0||(event.target instanceof Element&&event.target.closest("button"))) return;
          drag.current={x:event.clientX,y:event.clientY};
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event=>{
          if(!drag.current||!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const rect=event.currentTarget.getBoundingClientRect();
          const dx=event.clientX-drag.current.x,dy=event.clientY-drag.current.y;
          drag.current={x:event.clientX,y:event.clientY};
          setView(current=>{
            const frame=mapFrame(current);
            return mapView(current.zoom,current.x-dx/rect.width*frame.w,current.y-dy/rect.height*frame.h);
          });
        }}
        onLostPointerCapture={()=>{drag.current=null;}}>
        <svg aria-hidden="true" viewBox={`${bounds.left} ${bounds.top} ${bounds.w} ${bounds.h}`} preserveAspectRatio="none">
          <defs><pattern id={grid} width="52" height="51" patternUnits="userSpaceOnUse"><path d="M 52 0 H 0 V 51" fill="none" stroke="#3d7068" strokeOpacity=".13" strokeWidth="1"/></pattern></defs>
          <rect width="700" height="480" fill="#cde5e4"/>
          <path d={mapLand} fill="#e0ebd2" stroke="#93aa8c" strokeWidth="1.6"/>
          <rect width="700" height="480" fill={`url(#${grid})`}/>
          <text x="562" y="202" textAnchor="middle" fill="#3d7068" className="map-water-label">BIỂN ĐÔNG</text>
        </svg>
        {groups.map(group=>{
          const x=(group.x-bounds.left)/bounds.w*100,y=(group.y-bounds.top)/bounds.h*100;
          if(x<12||x>87||y<12||y>82) return null;
          return <button className="map-pin" key={group.id} type="button" aria-label={`${group.name}: ${group.items.length} chiến dịch`} data-empty={!group.items.length||undefined}
            aria-pressed={selected===group.id} style={{left:`${x}%`,top:`${y}%`}} onClick={()=>select(group.id)}>
            <span className="map-pin-point"><MapPin size={19} aria-hidden="true"/></span><span className="map-pin-name">{group.name}</span>
          </button>;
        })}
      </div>
      <div className="map-controls" aria-label="Điều khiển bản đồ">
        <button type="button" onClick={()=>zoom(.4)} disabled={view.zoom>=2.4} aria-label="Phóng to bản đồ"><Plus size={19} aria-hidden="true"/></button>
        <button type="button" onClick={()=>zoom(-.4)} disabled={view.zoom<=1} aria-label="Thu nhỏ bản đồ"><Minus size={19} aria-hidden="true"/></button>
        <button type="button" onClick={()=>setView(initialMapView)} disabled={view.zoom===1} aria-label="Đặt lại tầm nhìn"><RotateCcw size={16} aria-hidden="true"/></button>
      </div>
      {selected&&<button className="map-peek" type="button" aria-controls={resultId} aria-label={`Xem kết quả tại ${regionName}`} onClick={()=>{
        const result=resultRef.current;
        result?.focus({preventScroll:true});
        result?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
      }}>{shown.length} chiến dịch <ArrowDown size={17} aria-hidden="true"/></button>}
      <div className="map-caption">Miền Trung · <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a></div>
    </div>
    <aside className="map-side">
      <div><span className="map-kicker"><MapPin size={15} aria-hidden="true"/> Khám phá theo khu vực</span><h3>Bạn muốn góp ở đâu?</h3>
        <p id={hint}>Chọn ghim hoặc khu vực bên dưới. Ghim chỉ vùng tham chiếu, không phải địa chỉ bàn giao.</p></div>
      <div className="map-regions" aria-label="Lọc khu vực">
        <button type="button" aria-pressed={!selected} onClick={()=>select(null)}>Tất cả</button>
        {groups.map(group=><button type="button" key={group.id} aria-pressed={selected===group.id} onClick={()=>select(group.id)}>{group.name}</button>)}
      </div>
      <p className="map-result-status" id={resultId} ref={resultRef} role="status" tabIndex={-1}>{shown.length} chiến dịch{regionName?` · ${regionName}`:" trên bản đồ"}</p>
      {!shown.length&&<p>Chưa có lựa chọn phù hợp {regionName?"ở khu vực này":"trên bản đồ"}. Hãy thử đổi khu vực hoặc cách góp.</p>}
      <ul className="map-campaign-links">{shown.map(renderCampaign)}</ul>
      {unmapped.length>0&&<details className="map-unmapped"><summary>{unmapped.length} chiến dịch ở khu vực chưa có ghim</summary><ul className="map-campaign-links">{unmapped.map(renderCampaign)}</ul></details>}
    </aside>
  </div>;
}
