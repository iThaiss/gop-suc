"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin } from "lucide-react";
import { mapRegionId, mapRegionOptions, type MapRegionId } from "../lib/campaign-map";
import { vietnamTime } from "../lib/domain";
import { pointLabel } from "../lib/point-label";
import { agendaDayKey, agendaDayLabel, agendaHref, agendaSelection, agendaWeekLabel, parseAgendaDay, weekBeginning, type AgendaShift } from "../lib/volunteer-agenda";

const dayNames=["T2","T3","T4","T5","T6","T7","CN"];
const capFirst=(s:string)=>s?s.charAt(0).toUpperCase()+s.slice(1):s;

export function VolunteerAgenda({entries,today}:{entries:AgendaShift[];today:number}) {
  const params=useSearchParams();
  const region=mapRegionId(params.get("vung"));
  const filtered=region?entries.filter(entry=>entry.region===region):entries;
  const base=agendaSelection(filtered,today,params.get("tuan"),params.get("ngay"));
  const currentWeek=base.currentWeek;
  const maxWeek=Math.max(base.lastWeek,currentWeek+21);
  const requestedWeek=parseAgendaDay(params.get("tuan"));
  const requestedDay=parseAgendaDay(params.get("ngay"));
  const week=requestedWeek!==null?Math.min(maxWeek,Math.max(currentWeek,weekBeginning(requestedWeek))):base.week;
  const selectedDay=requestedDay!==null&&requestedDay>=today&&requestedDay>=week&&requestedDay<week+7?requestedDay:null;
  const thisWeek=filtered.filter(entry=>entry.day>=week&&entry.day<week+7);
  const days=Array.from({length:7},(_,i)=>({day:week+i,count:thisWeek.filter(entry=>entry.day===week+i).length}));
  const shown=selectedDay===null?thisWeek:thisWeek.filter(entry=>entry.day===selectedDay);
  const todayCount=filtered.filter(entry=>entry.day===today).length;
  const soonest=filtered[0]?.day;

  const regionCounts=new Map<MapRegionId,number>();
  for(const e of entries){if(e.region)regionCounts.set(e.region,(regionCounts.get(e.region)??0)+1);}
  const coreRegions=new Set<MapRegionId>(["ninh-binh","hue","da-nang","quang-nam"]);
  const visibleRegions=mapRegionOptions
    .filter(r=>coreRegions.has(r.id)||regionCounts.has(r.id)||r.id===region)
    .sort((a,b)=>(regionCounts.get(b.id)??0)-(regionCounts.get(a.id)??0));

  function change(nextRegion:MapRegionId|undefined,nextWeek?:number,nextDay?:number) {
    const url=agendaHref(nextRegion,nextWeek,nextDay);
    if(window.location.pathname+window.location.search!==url) window.history.pushState(null,"",url);
  }

  return <section className="volunteer-agenda" aria-label="Lịch ca còn chỗ">
    <div className="agenda-calendar panel">
      <div className="agenda-range">
        <div><span>Lịch theo tuần · Giờ Việt Nam</span><h2>{agendaWeekLabel(week)}</h2></div>
        <div className="agenda-arrows" aria-label="Chuyển tuần">
          <button type="button" aria-label="Tuần trước" title="Tuần trước" disabled={week<=currentWeek} onClick={()=>change(region,week-7)}><ChevronLeft size={20} aria-hidden="true"/></button>
          <button type="button" aria-label="Tuần sau" title="Tuần sau" disabled={week>=maxWeek} onClick={()=>change(region,week+7)}><ChevronRight size={20} aria-hidden="true"/></button>
        </div>
      </div>
      <div className="agenda-days" role="group" aria-label="Chọn ngày trong tuần">
        {days.map(({day,count},i)=>{
          const label=agendaDayLabel(day);
          const isToday=day===today;
          return <button type="button" key={day} disabled={day<today} aria-pressed={day===selectedDay} data-day={agendaDayKey(day)} data-today={isToday||undefined} data-has={count>0||undefined}
            aria-label={`${label}${isToday?", hôm nay":""}, ${count} ca còn chỗ`} onClick={()=>change(region,week,day)}>
            <span>{dayNames[i]}{isToday?" · Nay":""}</span>
            <strong>{Number(agendaDayKey(day).slice(-2))}</strong>
            <span className={count?"agenda-date-count has-shifts":"agenda-date-count"}>{count?`${count} ca`:"–"}</span>
          </button>;
        })}
      </div>
      <div className="agenda-filters">
        <div className="row agenda-quick-pills">
          <button type="button" aria-pressed={selectedDay===null} onClick={()=>change(region,week)}>Cả tuần ({thisWeek.length})</button>
          <button type="button" aria-pressed={selectedDay===today} onClick={()=>change(region,currentWeek,today)}>Hôm nay ({todayCount})</button>
        </div>
        <label className="agenda-region-select"><span>Khu vực</span><select value={region??""} onChange={event=>change(mapRegionId(event.target.value))}>
          <option value="">Mọi khu vực ({entries.length})</option>
          {visibleRegions.map(({id,name})=>{
            const c=regionCounts.get(id)??0;
            return <option key={id} value={id}>{c?`${name} (${c} ca)`:name}</option>;
          })}
        </select></label>
      </div>
    </div>

    <div className="agenda-results">
      <div className="agenda-results-head"><h2>{selectedDay===null?"Ca trong tuần":agendaDayLabel(selectedDay)}</h2><p role="status">{shown.length} ca còn chỗ</p></div>
      {shown.length?<ul className="agenda-list">{shown.map(entry=>{
        const meet=pointLabel(entry.meetingPoint);
        const sameAsArea=meet.trim().toLocaleLowerCase("vi")===entry.area.trim().toLocaleLowerCase("vi");
        return <li key={entry.id} className="panel agenda-item">
          <div>
            <div className="agenda-item-meta"><span><Clock3 size={15} aria-hidden="true"/><time dateTime={entry.startsAt}>{vietnamTime(entry.startsAt)}</time></span><span className="agenda-seats">Còn {entry.remaining} chỗ</span></div>
            <h3>{capFirst(entry.title)}</h3>
            <p className="agenda-project">Chiến dịch: <strong>{entry.campaign}</strong></p>
            <p className="agenda-meet"><MapPin size={15} aria-hidden="true"/>{sameAsArea?`Điểm tập trung tại ${entry.area}`:`${meet} · ${entry.area}`}</p>
          </div>
          <Link className="button" href={`/chien-dich/${entry.slug}?ca=${entry.id}&tu=lich#tinh-nguyen`} aria-label={`Chọn ca ${entry.title}`}>Chọn ca <ArrowUpRight size={16} aria-hidden="true"/></Link>
        </li>;
      })}</ul>:<div className="panel agenda-empty">
        <CalendarDays size={31} aria-hidden="true"/>
        <h3>{selectedDay===today&&filtered.length?"Hôm nay chưa có ca diễn ra":"Chưa có ca phù hợp"}</h3>
        <p>{filtered.length?"Các ngày khác vẫn đang có ca mở đăng ký. Bạn có thể xem cả tuần hoặc nhảy tới ca gần nhất.":"Khu vực này hiện chưa mở ca mới. Hãy thử xem mọi khu vực hoặc chọn góp hiện vật."}</p>
        <div className="row">
          {selectedDay!==null&&thisWeek.length>0&&<button type="button" className="button" onClick={()=>change(region,week)}>Xem cả tuần ({thisWeek.length} ca)</button>}
          {soonest!==undefined&&(selectedDay!==soonest||!thisWeek.length)&&<button type="button" className={selectedDay!==null&&thisWeek.length>0?"button outline":"button"} onClick={()=>change(region,weekBeginning(soonest),soonest)}>Tới ca gần nhất ({agendaDayLabel(soonest)})</button>}
          {region&&<button type="button" className="button outline" onClick={()=>change(undefined)}>Xem mọi khu vực ({entries.length})</button>}
          {!filtered.length&&!region&&<Link className="button outline" href="/?cach=hien-vat#chien-dich">Tìm nơi góp hiện vật</Link>}
        </div>
      </div>}
    </div>
  </section>;
}
