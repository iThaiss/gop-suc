import { regionForLocation, type MapRegionId } from "./campaign-map.ts";
import type { Campaign, VolunteerShift } from "./domain.ts";

const dayMs=86_400_000;
const vietnamOffsetMs=7*3_600_000;
const weekdays=["Thứ Hai","Thứ Ba","Thứ Tư","Thứ Năm","Thứ Sáu","Thứ Bảy","Chủ Nhật"];
export const agendaPath="/lich-tinh-nguyen";

export type AgendaShift={
  id:number;slug:string;title:string;startsAt:string;meetingPoint:string;remaining:number;
  campaign:string;area:string;region:MapRegionId|null;day:number;
};

export function vietnamDay(timestamp:number) {
  return Math.floor((timestamp+vietnamOffsetMs)/dayMs);
}
export function agendaDayKey(day:number) {
  return new Date(day*dayMs).toISOString().slice(0,10);
}
export function parseAgendaDay(input:unknown) {
  if(typeof input!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(input)) return null;
  const day=Date.parse(input+"T00:00:00Z")/dayMs;
  return Number.isInteger(day)&&agendaDayKey(day)===input ? day : null;
}
export function weekBeginning(day:number) {
  // 1970-01-01 was Thursday. This keeps the first column Monday.
  return day-((day+3)%7+7)%7;
}
export function agendaDayLabel(day:number) {
  const weekDay=day-weekBeginning(day);
  const [year,month,date]=agendaDayKey(day).split("-");
  return `${weekdays[weekDay]}, ${date}/${month}/${year}`;
}
export function agendaWeekLabel(week:number) {
  const [firstYear,firstMonth,firstDate]=agendaDayKey(week).split("-");
  const [lastYear,lastMonth,lastDate]=agendaDayKey(week+6).split("-");
  return `${firstDate}/${firstMonth}${firstYear===lastYear?"":"/"+firstYear} – ${lastDate}/${lastMonth}/${lastYear}`;
}

export function agendaEntries(campaigns:readonly Pick<Campaign,"slug"|"status"|"title"|"location">[],shifts:readonly VolunteerShift[],now:number):AgendaShift[] {
  const active=new Map(campaigns.filter(c=>c.status==="active").map(c=>[c.slug,c]));
  return shifts.flatMap(shift=>{
    const campaign=active.get(shift.slug), timestamp=Date.parse(shift.startsAt);
    const remaining=shift.capacity-shift.reserved;
    if(!campaign||remaining<=0||!Number.isFinite(timestamp)||timestamp<=now) return [];
    return [{id:shift.id,slug:shift.slug,title:shift.title,startsAt:shift.startsAt,meetingPoint:shift.location,remaining,
      campaign:campaign.title,area:campaign.location,region:regionForLocation(campaign.location)?.id??null,day:vietnamDay(timestamp)}];
  }).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)||a.id-b.id);
}

export function agendaSelection(entries:readonly AgendaShift[],today:number,weekInput:unknown,dayInput:unknown) {
  const currentWeek=weekBeginning(today);
  const lastWeek=weekBeginning(entries.at(-1)?.day??today);
  const requestedWeek=parseAgendaDay(weekInput), requestedDay=parseAgendaDay(dayInput);
  const fallback=weekBeginning(entries[0]?.day??today);
  const week=Math.min(lastWeek,Math.max(currentWeek,requestedWeek!==null?weekBeginning(requestedWeek):requestedDay!==null?weekBeginning(requestedDay):fallback));
  const selectedDay=requestedDay!==null&&requestedDay>=today&&requestedDay>=week&&requestedDay<week+7?requestedDay:null;
  const thisWeek=entries.filter(entry=>entry.day>=week&&entry.day<week+7);
  const days=Array.from({length:7},(_,i)=>({day:week+i,count:thisWeek.filter(entry=>entry.day===week+i).length}));
  return {currentWeek,lastWeek,week,selectedDay,days,shown:selectedDay===null?thisWeek:thisWeek.filter(entry=>entry.day===selectedDay)};
}

export function agendaHref(region?:MapRegionId,week?:number,day?:number) {
  const query=new URLSearchParams();
  if(region) query.set("vung",region);
  if(week!==undefined) query.set("tuan",agendaDayKey(week));
  if(day!==undefined) query.set("ngay",agendaDayKey(day));
  return agendaPath+(query.size?"?"+query:"");
}
