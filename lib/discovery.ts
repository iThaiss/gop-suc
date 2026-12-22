import type { Campaign, Need, VolunteerShift } from "./domain.ts";
import type { MapRegionId } from "./campaign-map.ts";

export const discoveryModes=["all","tien","hien-vat","tinh-nguyen"] as const;
export type DiscoveryMode=(typeof discoveryModes)[number];
export const discoveryLabels={all:"Tất cả cách góp",tien:"Tiền mô phỏng","hien-vat":"Hiện vật","tinh-nguyen":"Tình nguyện"};

export function discoveryMode(value:unknown):DiscoveryMode {
  return discoveryModes.find(mode=>mode===value)??"all";
}

type GoodsOffer={id:number;name:string;unit:string;remaining:number};
type ShiftOffer={id:number;title:string;startsAt:string;remaining:number};
export type DiscoveryOffers={cash:boolean;goods:GoodsOffer[];shifts:ShiftOffer[]};
export const emptyOffers:DiscoveryOffers={cash:false,goods:[],shifts:[]};

export function discoveryOffers(campaigns:readonly Pick<Campaign,"status"|"slug">[],needs:readonly Need[],shifts:readonly VolunteerShift[],now:number) {
  const results=new Map<string,DiscoveryOffers>();
  for(const campaign of campaigns) if(campaign.status==="active") results.set(campaign.slug,{cash:true,goods:[],shifts:[]});
  for(const {slug,id,name,unit,target,received,pledged} of needs) {
    const remaining=target-received-pledged;
    if(remaining>0) results.get(slug)?.goods.push({id,name,unit,remaining});
  }
  for(const {slug,id,title,startsAt,capacity,reserved} of shifts) {
    const remaining=capacity-reserved;
    if(remaining>0&&Date.parse(startsAt)>now) results.get(slug)?.shifts.push({id,title,startsAt,remaining});
  }
  return results;
}

export function acceptsDiscoveryMode(offers:DiscoveryOffers,mode:DiscoveryMode) {
  return mode==="all"||(mode==="tien"?offers.cash:mode==="hien-vat"?offers.goods.length>0:offers.shifts.length>0);
}

export function discoveryHref({query,category,map,mode,region,sort}:{sort?:string;query:string;category:string;map:boolean;mode:DiscoveryMode;region?:MapRegionId}) {
  const params=new URLSearchParams();
  if(category) params.set("nhom",category);
  if(query) params.set("q",query);
  if(map) params.set("kieu","ban-do");
  if(mode!=="all") params.set("cach",mode);
  if(region) params.set("vung",region);
  if(sort) params.set("xep",sort);
  return (params.size?"/?"+params.toString():"/")+"#chien-dich";
}
