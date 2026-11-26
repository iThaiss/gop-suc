"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin } from "lucide-react";
import { mapRegionId, mapRegionOptions, type MapRegionId } from "../lib/campaign-map";
import { vietnamTime } from "../lib/domain";
import { agendaDayKey, agendaDayLabel, agendaHref, agendaSelection, agendaWeekLabel, weekBeginning, type AgendaShift } from "../lib/volunteer-agenda";

const dayNames=["T2","T3","T4","T5","T6","T7","CN"];

export function VolunteerAgenda({entries,today}:{entries:AgendaShift[];today:number}) {
  const params=useSearchParams();
  const region=mapRegionId(params.get("vung"));
  const filtered=region?entries.filter(entry=>entry.region===region):entries;
  const {currentWeek,lastWeek,week,selectedDay,days,shown}=agendaSelection(filtered,today,params.get("tuan"),params.get("ngay"));
  const soonest=filtered[0]?.day;

  function change(nextRegion:MapRegionId|undefined,nextWeek?:number,nextDay?:number) {
    const url=agendaHref(nextRegion,nextWeek,nextDay);
    if(window.location.pathname+window.location.search!==url) window.history.pushState(null,"",url);
  }

  return <section className="volunteer-agenda" aria-label="Lịch ca còn chỗ">
    <div className="agenda-calendar panel">
      <div className="agenda-range">
        <div><span>Giờ Việt Nam</span><h2>{agendaWeekLabel(week)}</h2></div>
        <div className="agenda-arrows" aria-label="Chuyển tuần">
          <button type="button" aria-label="Tuần trước" disabled={week<=currentWeek} onClick={()=>change(region,week-7)}><ChevronLeft size={22} aria-hidden="true"/></button>
          <button type="button" aria-label="Tuần sau" disabled={week>=lastWeek} onClick={()=>change(region,week+7)}><ChevronRight size={22} aria-hidden="true"/></button>
        </div>
      </div>
      <div className="agenda-days" role="group" aria-label="Chọn ngày trong tuần">
        {days.map(({day,count},i)=>{
          const label=agendaDayLabel(day);
          return <button type="button" key={day} disabled={day<today} aria-pressed={day===selectedDay} data-day={agendaDayKey(day)} data-today={day===today||undefined}
            aria-label={`${label}${day===today?", hôm nay":""}, ${count} ca còn chỗ`} onClick={()=>change(region,week,day)}>
            <span>{dayNames[i]}</span><strong>{Number(agendaDayKey(day).slice(-2))}</strong><span className="agenda-date-count">{count||"·"}</span>
          </button>;
        })}
      </div>
      <div className="agenda-filters">
        <div className="row">
          <button type="button" aria-pressed={selectedDay===null} onClick={()=>change(region,week)}>Cả tuần</button>
          <button type="button" aria-pressed={selectedDay===today} onClick={()=>change(region,currentWeek,today)}>Hôm nay</button>
        </div>
        <label>Khu vực<select value={region??""} onChange={event=>change(mapRegionId(event.target.value))}>
          <option value="">Mọi khu vực</option>
          {mapRegionOptions.map(({id,name})=><option key={id} value={id}>{name}</option>)}
        </select></label>
      </div>
    </div>

    <div className="agenda-results">
      <div className="agenda-results-head"><h2>{selectedDay===null?"Ca trong tuần":agendaDayLabel(selectedDay)}</h2><p role="status">{shown.length} ca còn chỗ</p></div>
      {shown.length?<ul className="agenda-list">{shown.map(entry=><li key={entry.id} className="panel agenda-item">
        <div>
          <div className="agenda-item-meta"><span><Clock3 size={16} aria-hidden="true"/><time dateTime={entry.startsAt}>{vietnamTime(entry.startsAt)}</time></span><span className="agenda-seats">Còn {entry.remaining} chỗ</span></div>
          <h3>{entry.title}</h3>
          <p className="agenda-project">{entry.campaign} · {entry.area}</p>
          <p className="agenda-meet"><MapPin size={16} aria-hidden="true"/>{entry.meetingPoint}</p>
        </div>
        <Link className="button" href={`/chien-dich/${entry.slug}?ca=${entry.id}#tinh-nguyen`} aria-label={`Chọn ca ${entry.title}`}>Chọn ca <ArrowUpRight size={16} aria-hidden="true"/></Link>
      </li>)}</ul>:<div className="panel agenda-empty">
        <CalendarDays size={31} aria-hidden="true"/>
        <h3>Chưa có ca phù hợp</h3>
        <p>{filtered.length?"Bạn có thể mở cả tuần hoặc tới ngày có ca còn chỗ.":"Hãy thử đổi khu vực hoặc chọn một cách góp khác."}</p>
        <div className="row">
          {selectedDay!==null&&<button type="button" className="button outline" onClick={()=>change(region,week)}>Xem cả tuần</button>}
          {soonest!==undefined&&<button type="button" className="button outline" onClick={()=>change(region,weekBeginning(soonest),soonest)}>Tới ca gần nhất</button>}
          {region&&<button type="button" className="button outline" onClick={()=>change(undefined)}>Xem mọi khu vực</button>}
          {!filtered.length&&<Link className="button outline" href="/?cach=hien-vat#chien-dich">Tìm nơi góp hiện vật</Link>}
        </div>
      </div>}
    </div>
  </section>;
}
