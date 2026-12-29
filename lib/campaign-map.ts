import type { Campaign } from "./domain.ts";

export const mapWidth=700;
export const mapHeight=480;
// Natural Earth v5.1.2, 1:50m land; clipped to the viewport below.
export const mapLand="M0 480L0 0L106.4 0L111.6 13.1L156.9 39.5L207.2 77.7L205 86.2L218.7 96.5L252.5 116.8L273 138.2L281 158.5L293.5 161.8L307.6 156.8L321.7 154.8L331.7 156.4L346.9 178.7L368.1 198.7L378.3 217L386.5 214.5L393.4 217.3L395.1 232.7L398.2 242.8L426.6 272.2L440.1 300L473.9 344.9L498.9 370.5L516.6 384.9L537 397.2L557 447L564.8 480Z";

const regions=[
  {id:"ninh-binh",name:"Ninh Bình",aliases:["ninh binh","tinh ninh binh","tp ninh binh","hoa lu"],longitude:105.97,latitude:20.25},
  {id:"ha-noi",name:"Hà Nội",aliases:["ha noi","tp ha noi","thanh pho ha noi"],longitude:105.85,latitude:21.02},
  {id:"nghe-an",name:"Nghệ An",aliases:["nghe an","tinh nghe an","vinh","tp vinh"],longitude:105.68,latitude:18.67},
  {id:"ha-tinh",name:"Hà Tĩnh",aliases:["ha tinh","tinh ha tinh"],longitude:105.90,latitude:18.34},
  {id:"quang-binh",name:"Quảng Bình",aliases:["quang binh","tinh quang binh","dong hoi"],longitude:106.62,latitude:17.47},
  {id:"quang-tri",name:"Quảng Trị",aliases:["quang tri","tinh quang tri","dong ha"],longitude:107.10,latitude:16.82},
  {id:"hue",name:"Huế",aliases:["hue","thua thien hue","thanh pho hue","tp hue"],longitude:107.59,latitude:16.47},
  {id:"da-nang",name:"Đà Nẵng",aliases:["da nang","thanh pho da nang","tp da nang"],longitude:108.20,latitude:16.06},
  {id:"quang-nam",name:"Quảng Nam",aliases:["quang nam","tinh quang nam","tam ky","hoi an"],longitude:108.47,latitude:15.57},
  {id:"tp-hcm",name:"TP. Hồ Chí Minh",aliases:["tp hcm","tp ho chi minh","thanh pho ho chi minh","ho chi minh","sai gon"],longitude:106.70,latitude:10.78},
] as const;

export type MapRegionId=(typeof regions)[number]["id"];
export const mapRegionOptions=regions.map(({id,name})=>({id,name}));
export type MapCampaign=Pick<Campaign,"slug"|"title"|"location"|"category"|"status"|"pin"|"pin_demo">;
export type MapView={zoom:number;x:number;y:number};
const normalize=(text:string)=>text.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d").replace(/[^a-z0-9]+/g," ").trim();

export function regionForLocation(location:string) {
  const alias=normalize(location);
  return regions.find(region=>(region.aliases as readonly string[]).includes(alias));
}
export function mapRegionId(value:unknown) {
  return regions.find(region=>region.id===value)?.id;
}
export function mapRegionName(id: MapRegionId) {
  return regions.find(region=>region.id===id)?.name??id;
}

export function mapPoint(longitude:number,latitude:number) {
  return {x:(longitude-106.75)/2.7*mapWidth,y:(16.95-latitude)/1.9*mapHeight};
}

export function mapCampaigns<T extends MapCampaign>(campaigns:readonly T[]) {
  const publicCampaigns=campaigns.filter(campaign=>campaign.status==="active"||campaign.status==="closed");
  const groups=regions.flatMap(region=>{
    const items=publicCampaigns.filter(campaign=>regionForLocation(campaign.location)?.id===region.id);
    return items.length?[{id:region.id,name:region.name,...mapPoint(region.longitude,region.latitude),items}]:[];
  });
  return {groups,unmapped:publicCampaigns.filter(campaign=>!campaign.pin&&!regionForLocation(campaign.location))};
}

export const initialMapView={zoom:1,x:mapWidth/2,y:mapHeight/2};
const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));
export function mapView(zoom:number,x:number,y:number):MapView {
  zoom=clamp(zoom,1,2.4);
  const w=mapWidth/zoom,h=mapHeight/zoom;
  return {zoom,x:clamp(x,w/2,mapWidth-w/2),y:clamp(y,h/2,mapHeight-h/2)};
}
export function mapFrame(view:MapView) {
  const w=mapWidth/view.zoom,h=mapHeight/view.zoom;
  return {w,h,left:view.x-w/2,top:view.y-h/2};
}
