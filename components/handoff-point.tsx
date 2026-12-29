import { Clock3, MapPin } from "lucide-react";
import type { PublicPoint } from "../lib/domain";
import { pointLabel } from "../lib/point-label";

export function HandoffPoint({point,fallback,compact=false}:{point:Partial<PublicPoint>;fallback?:string|null;compact?:boolean}) {
  if(!point.point_name||!point.point_address||!point.point_hours) return fallback?<div className="handoff-point compact"><span>{pointLabel(fallback)}</span><small>Chưa có địa chỉ chỉ đường công khai.</small></div>:null;
  const maps=new URL("https://www.google.com/maps/dir/");
  maps.searchParams.set("api","1");
  maps.searchParams.set("destination",point.point_address);
  return <div className={`handoff-point${compact?" compact":""}`}>
    <strong><MapPin size={17} aria-hidden="true"/>{pointLabel(point.point_name)}</strong>
    <span>{point.point_address}</span>
    <span><Clock3 size={16} aria-hidden="true"/>{point.point_hours}</span>
    {point.point_map===1&&<a href={maps.href} target="_blank" rel="noopener noreferrer">Mở Google Maps</a>}
  </div>;
}
