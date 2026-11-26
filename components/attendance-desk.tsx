"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./client";
import { vietnamTime, type VolunteerBooking } from "../lib/domain";

export function AttendanceDesk({slug}:{slug:string}) {
  const router=useRouter();
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [result,setResult]=useState<{booking:VolunteerBooking;duplicate:boolean}>();
  const normalized=code.trim().toLowerCase();
  return <div className="attendance-desk">
    <h4>Điểm danh bằng mã phiếu</h4>
    <p>Chỉ nhập mã khi tình nguyện viên đã đến. Mở từ 1 giờ trước đến 12 giờ sau giờ bắt đầu ca.</p>
    <form className="form admin-form" onSubmit={async event=>{
      event.preventDefault();if(busy||!/^[a-f0-9]{32}$/.test(normalized)) return;
      setBusy(true);setError("");setResult(undefined);
      try {
        const next=await api<{booking:VolunteerBooking;duplicate:boolean}>({action:"checkInVolunteer",slug,code:normalized});
        setResult(next);setCode("");router.refresh();
      } catch(e) {setError(e instanceof Error?e.message:"Chưa điểm danh được.");}
      finally {setBusy(false);}
    }}>
      <label>Mã phiếu tình nguyện<input value={code} onChange={e=>setCode(e.target.value)} placeholder="Dán mã tra cứu 32 ký tự" autoComplete="off" spellCheck={false} maxLength={40} required/></label>
      <button className="button" disabled={busy||!/^[a-f0-9]{32}$/.test(normalized)}>{busy?"Đang điểm danh…":"Xác nhận đã đến"}</button>
    </form>
    {error&&<p className="error" role="alert">{error}</p>}
    {result&&<p role="status"><strong>{result.duplicate?"Phiếu đã điểm danh trước đó":"Đã xác nhận tham gia"}</strong> · {result.booking.title}{result.booking.checked_in_at&&` · ${vietnamTime(result.booking.checked_in_at)}`}</p>}
  </div>;
}
