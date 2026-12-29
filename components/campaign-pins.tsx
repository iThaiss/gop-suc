"use client";

import {useEffect,useRef,useState} from "react";
import {regionForLocation} from "../lib/campaign-map";
import {money} from "../lib/domain";
import type {Map as LeafletMap} from "leaflet";

import {coordinates} from "../lib/coordinates";
type Pin={pin?:string;pin_demo?:number;slug:string;title:string;location:string;photo:string;received:number};

function isMainlandVietnam([lat,lng]:[number,number]){
  if(lat<8.4||lat>23.4||lng<102.1||lng>109.5) return false;
  if(lat>=20.3) return lng<=108.1;
  if(lat>=17.5) return lng<=106.6+(20.3-lat)*0.36;
  if(lat>=15.0) return lng<=107.6+(17.5-lat)*0.66;
  return true;
}

// Leaflet treats string content as HTML. Keep all campaign data in DOM properties.
function card(item:Pin){
  const link=document.createElement("a");
  link.href="/chien-dich/"+encodeURIComponent(item.slug);
  link.className="pin-card";
  const image=new Image();
  image.src=item.photo;image.alt="";
  const title=document.createElement("strong");
  title.textContent=item.title;
  const amount=document.createElement("span");
  amount.textContent="Đã ủng hộ: "+money(item.received);
  const action=document.createElement("b");
  action.textContent="Xem chi tiết →";
  const note=document.createElement("small");
  note.textContent=item.location;
  note.style.marginInline="12px";
  link.append(image,title,amount,note,action);
  return link;
}

export function CampaignPins({items}:{items:Pin[]}){
  const container=useRef<HTMLDivElement>(null);
  const reset=useRef<()=>void>(()=>{});
  const retry=useRef<()=>void>(()=>{});
  const [error,fail]=useState(false);
  useEffect(()=>{
    let disposed=false,map:LeafletMap|undefined,observer:ResizeObserver|undefined;
    fail(false);
    void import("leaflet").then(L=>{
      if(disposed||!container.current)return;
      const animate=!matchMedia("(prefers-reduced-motion: reduce)").matches;
      const view=L.map(container.current,{minZoom:2,maxZoom:18,scrollWheelZoom:false,zoomAnimation:animate,fadeAnimation:animate,markerZoomAnimation:animate});
      map=view;
      const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
        referrerPolicy:"strict-origin-when-cross-origin",attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).addTo(view);
      const missing=new Set<HTMLElement>();
      tiles.on("tileerror",e=>{missing.add(e.tile);if(!disposed)fail(true)});
      tiles.on("tileunload",e=>{if(missing.delete(e.tile)&&!disposed&&!missing.size)fail(false)});
      retry.current=()=>tiles.redraw();
      const points=L.latLngBounds([]);
      const pins=items.flatMap(item=>{
        const region=regionForLocation(item.location);
        const raw=coordinates(item.pin);
        const coords=raw&&isMainlandVietnam(raw)?raw:undefined;
        if(!coords&&!region)return [];
        const point=coords?L.latLng(coords):L.latLng(region!.latitude,region!.longitude);
        points.extend(point);
        return [{point,item}];
      });
      const layer=L.layerGroup().addTo(view);
      function layout(){
        layer.clearLayers();
        const zoom=view.getZoom();
        const wide=zoom>=9;
        const stepX=wide?46:18, stepY=wide?48:18;
        const offsets=wide?[0,-46,46]:[0,-20,-10];
        const used:import("leaflet").Point[]=[];
        for(const {point,item} of pins){
          const pos=view.latLngToLayerPoint(point);
          let offset=0,row=0;
          for(let k=1;used.some(p=>Math.abs(p.x-pos.x-offset)<stepX&&Math.abs(p.y-pos.y+row*stepY)<stepY);k++){
            offset=offsets[k%3];row=Math.floor(k/3);
          }
          used.push(pos.add([offset,-row*stepY]));
          const photo=new Image();
          photo.src=item.photo;photo.alt="";photo.draggable=false;
          const size=wide?44:38, height=wide?46:40;
          const icon=L.divIcon({className:"campaign-pin",html:photo,iconSize:[size,height],
            iconAnchor:[size/2-offset,height+row*stepY],popupAnchor:[offset,-height-row*stepY]});
          const marker=L.marker(point,{icon,title:item.title,riseOnHover:true}).addTo(layer);
          marker.getElement()?.setAttribute("aria-label",item.location+" · "+item.title);
          const popup=card(item);
          marker.bindPopup(popup,{minWidth:210,maxWidth:230,autoPanPadding:[16,20],className:"campaign-pop"});
          marker.on("popupopen",()=>{
            marker.getElement()?.classList.add("picked");
            if(document.activeElement===marker.getElement())popup.focus({preventScroll:true});
          });
          marker.on("popupclose",()=>marker.getElement()?.classList.remove("picked"));
        }
      }
      reset.current=()=>{
        view.closePopup();
        if(points.isValid())view.fitBounds(points,{paddingTopLeft:[64,76],paddingBottomRight:[64,44],maxZoom:pins.length===1&&!pins[0].item.pin?11:16,animate:false});
        else view.setView([16.04,108.02],8);
      };
      reset.current();
      layout();
      view.on("zoomend",layout);
      observer=new ResizeObserver(()=>view.invalidateSize());
      observer.observe(container.current);
    }).catch(()=>{if(!disposed)fail(true)});
    return ()=>{disposed=true;observer?.disconnect();retry.current=()=>{};reset.current=()=>{};map?.remove()};
  },[items]);
  return <div className="pins-frame">
    <div ref={container} className="pins-map" role="region" aria-label="Bản đồ ghim chiến dịch"/>
    <button type="button" className="pins-reset" onClick={()=>reset.current()}>Xem toàn vùng</button>
    {error&&<small role="status">Chưa tải đủ nền bản đồ.<button type="button" onClick={()=>retry.current()}>Tải lại</button></small>}
  </div>;
}
