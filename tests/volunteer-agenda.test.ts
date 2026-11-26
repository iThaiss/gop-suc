import assert from "node:assert/strict";
import { test } from "node:test";
import { agendaDayKey, agendaDayLabel, agendaEntries, agendaHref, agendaSelection, agendaWeekLabel, parseAgendaDay, vietnamDay, weekBeginning } from "../lib/volunteer-agenda.ts";
import type { Campaign, VolunteerShift } from "../lib/domain.ts";

const day=(iso:string)=>parseAgendaDay(iso)!;
const campaign=(slug:string,status:Campaign["status"]="active")=>({slug,status,title:slug,location:"Quảng Nam"});
const shift=(id:number,slug:string,startsAt:string,reserved=0):VolunteerShift=>({id,slug,startsAt,reserved,title:"Đóng gói",location:"Điểm demo",capacity:4});

test("chia ngày và tuần theo giờ Việt Nam, kể cả đổi ngày và đổi năm",()=>{
  assert.equal(agendaDayKey(vietnamDay(Date.parse("2026-11-29T16:59:59Z"))),"2026-11-29");
  assert.equal(agendaDayKey(vietnamDay(Date.parse("2026-11-29T17:00:00Z"))),"2026-11-30");
  assert.equal(weekBeginning(day("2026-11-29")),day("2026-11-23"));
  assert.equal(weekBeginning(day("2026-11-30")),day("2026-11-30"));
  assert.equal(agendaWeekLabel(day("2026-12-28")),"28/12/2026 – 03/01/2027");
  assert.equal(agendaDayLabel(day("2026-11-30")),"Thứ Hai, 30/11/2026");
  assert.equal(parseAgendaDay("2026-02-30"),null);
});

test("chỉ gom ca tương lai còn chỗ và bỏ ca của chiến dịch chưa công khai hoặc đã đóng",()=>{
  const open=campaign("open"),now=Date.parse("2026-11-26T00:00:00Z");
  const entries=agendaEntries([open,campaign("draft","draft"),campaign("closed","closed")],[
    shift(1,"open","2026-11-29T17:00:00Z"),shift(2,"open","2026-11-29T16:59:00Z",2),shift(3,"open","2026-11-27T00:00:00Z",4),
    shift(4,"open","2026-11-26T00:00:00Z"),shift(5,"draft","2026-11-27T00:00:00Z"),shift(6,"closed","2026-11-28T00:00:00Z"),
  ],now);
  assert.deepEqual(entries.map(e=>[e.id,agendaDayKey(e.day),e.remaining,e.region]),[[2,"2026-11-29",2,"quang-nam"],[1,"2026-11-30",4,"quang-nam"]]);
  assert.deepEqual(Object.keys(entries[0]).sort(),["area","campaign","day","id","meetingPoint","region","remaining","slug","startsAt","title"]);
  const today=day("2026-11-26");
  assert.deepEqual(agendaSelection(entries,today,null,null).shown.map(e=>e.id),[2]);
  assert.deepEqual(agendaSelection(entries,today,null,"2026-11-30").shown.map(e=>e.id),[1]);
  assert.equal(agendaSelection(entries,today,"2039-01-01",null).week,day("2026-11-30"));
  assert.equal(agendaSelection([],today,"2026-01-01",null).week,day("2026-11-23"));
  assert.match(agendaHref("quang-nam",day("2026-11-30"),day("2026-11-30")),/vung=quang-nam&tuan=2026-11-30&ngay=2026-11-30$/);
});
