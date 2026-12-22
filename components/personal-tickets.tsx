"use client";

import Link from "next/link";
import {useState} from "react";
import {money,vietnamTime} from "../lib/domain";
import type {library} from "../lib/member-account.server";

type Entries=Awaited<ReturnType<typeof library>>;
const filterLabels={all:"Tất cả",pending:"Đang chờ",cash:"Góp tiền",goods:"Hiện vật",shift:"Tình nguyện"};

export function PersonalTickets({entries,attended}:{entries:Entries;attended:string[]}){
  const [filter,choose]=useState("all");
  const [limit,show]=useState(5);
  const rows=entries.filter(e=>filter==="all"||(filter==="pending"?e.status==="pending":filter===(e.kind==="shift"?"shift":e.unit?"goods":"cash")));
  const total=entries.reduce((sum,e)=>sum+(e.kind==="gift"&&!e.unit&&e.status==="confirmed"?Number(e.amount):0),0);
  return <section className="panel personal-tickets">
    <div className="ticket-title"><h2>Phiếu của tôi · {entries.length}</h2>
      {total>0&&<span>Đã góp qua phiếu đã lưu: <b>{money(total)}</b></span>}
    </div>
    {!entries.length?<p>Khi góp sức, chọn “Lưu phiếu riêng” để theo dõi tại đây. <Link href="/tra-cuu">Tra bằng mã phiếu</Link></p>:<>
      <div role="group" aria-label="Lọc phiếu" className="ticket-filters">
        {Object.entries(filterLabels).map(([id,label])=><button key={id} aria-pressed={filter===id} onClick={()=>{choose(id);show(5)}}>{label}</button>)}
      </div>
      {!rows.length&&<p role="status">Không có phiếu trong nhóm này.</p>}
      {rows.slice(0,limit).map(a=>{
        const checked=attended.includes(a.reference);
        const status=checked?"Đã điểm danh":a.status==="confirmed"?"Đã nhận":a.status==="cancelled"?"Đã hủy":a.status==="booked"?"Đã đặt":a.unit?"Chờ bàn giao":"Chờ xác nhận";
        return <Link key={a.reference} className="mine" href={"/tra-cuu?ma="+a.reference}>
          <span>{a.title}<small>{a.startsAt?a.item+" · "+vietnamTime(a.startsAt):a.unit?a.item+" · "+(a.actual==null?a.amount:a.actual)+" "+a.unit+(a.actual!=null&&a.amount!==a.actual?" (hẹn "+a.amount+")":""):money(Number(a.amount))}</small></span>
          <small className="ticket-state" data-pending={a.status==="pending"}>{status}</small>
        </Link>;
      })}
      {limit<rows.length&&<button className="button outline" onClick={()=>show(limit+5)}>Xem thêm</button>}
    </>}
  </section>;
}
