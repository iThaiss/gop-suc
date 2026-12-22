"use client";
import {useEffect,useRef,useState} from "react";
import {coordinates} from "../lib/coordinates";
import {regionForLocation} from "../lib/campaign-map";
import type {Map,Marker,LatLng} from "leaflet";

export function PinPicker({initial="",area="",demo=false}:{initial?:string;area?:string;demo?:boolean}){
  const [value,set]=useState(initial),[open,toggle]=useState(false),[failed,fail]=useState(false);
  const field=useRef<HTMLInputElement>(null),box=useRef<HTMLDivElement>(null);
  const draw=useRef<(s:string)=>void>(()=>{});
  useEffect(()=>{
    const input=field.current!,form=input.form;
    const reset=()=>{set(initial);toggle(false)};
    form?.addEventListener("reset",reset);
    return ()=>form?.removeEventListener("reset",reset);
  },[initial]);
  useEffect(()=>{
    field.current?.setCustomValidity(value.trim()&&!coordinates(value.trim())?"Nhập vĩ độ, kinh độ. Ví dụ: 16.061, 108.205":"");
    draw.current(value);
  },[value,open]);
  useEffect(()=>{
    if(!open)return;
    let view:Map|undefined,marker:Marker|undefined,dead=false;
    fail(false);
    void import("leaflet").then(L=>{
      if(dead||!box.current)return;
      const region=regionForLocation((field.current?.form?.elements.namedItem("location") as HTMLInputElement|null)?.value||area);
      const map=view=L.map(box.current,{scrollWheelZoom:false,maxZoom:18});
      map.setView(region?[region.latitude,region.longitude]:[16.05,107.8],region?12:6);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{referrerPolicy:"strict-origin-when-cross-origin",attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
      const place=(p:LatLng)=>set(p.lat.toFixed(6)+", "+p.wrap().lng.toFixed(6));
      map.on("click",e=>place(e.latlng));
      draw.current=s=>{
        const pt=coordinates(s.trim());
        if(!pt){marker?.remove();marker=undefined;return}
        if(!marker){
          marker=L.marker(pt,{draggable:true,title:"Kéo để đổi vị trí",icon:L.divIcon({className:"chosen-pin",iconSize:[30,30],iconAnchor:[15,33]})}).addTo(map);
          marker.on("dragend",()=>place(marker!.getLatLng()));
        }else marker.setLatLng(pt);
        map.setView(pt,Math.max(15,map.getZoom()),{animate:false});
      };
      draw.current(field.current?.value??"");
    }).catch(()=>{if(!dead)fail(true)});
    return ()=>{dead=true;draw.current=()=>{};view?.remove()};
  },[open,area]);
  return <div className="pin-editor">
    <button type="button" aria-expanded={open} onClick={()=>toggle(!open)}>{open?"Thu gọn bản đồ":value?"Chỉnh vị trí trên bản đồ":"Ghim vị trí trên bản đồ"}</button>
    {demo&&value===initial&&<small>Vị trí minh họa · hãy thay bằng điểm công khai.</small>}
    {open&&<><small>Chạm bản đồ hoặc kéo ghim. Chỉ chọn nơi được phép công khai.</small>
      <div ref={box} className="pin-picker" aria-label="Chọn vị trí chiến dịch"/>
      {failed&&<small>Không tải được bản đồ. Bạn có thể nhập tọa độ bên dưới.</small>}</>}
    <label hidden={!open} style={{display:open?"grid":"none"}}>Vĩ độ, kinh độ
      <input name="pin" ref={field} value={value} placeholder="16.061, 108.205" maxLength={48} onChange={e=>set(e.target.value)} onInvalid={()=>toggle(true)}/>
    </label>
    {value&&<small>{!open&&value} <button type="button" onClick={()=>set("")}>Bỏ ghim</button></small>}
  </div>
}
