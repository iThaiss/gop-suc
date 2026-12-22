"use client";
import {SaveTicket} from "./member-tools";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarDays, MapPin, X } from "lucide-react";
import { api, Share } from "./client";
import { PrivateReceiptLink } from "./private-receipt-link";
import { CalendarLink } from "./calendar-link";
import { ReceiptCodeActions } from "./saved-receipts";
import { requestAttempt, type Attempt } from "../lib/retry";
import { shiftSharePath, vietnamTime, type VolunteerBooking, type VolunteerShift } from "../lib/domain";

export function VolunteerShifts({items,open,initialShift,sharedShift,now}: {items:VolunteerShift[];open:boolean;initialShift?:number;sharedShift?:number;now:number}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const router=useRouter();
  const [selected,setSelected]=useState<VolunteerShift>();
  const [booking,setBooking]=useState<VolunteerBooking>();
  const [actionToken,setActionToken]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [savePrivate,save]=useState(false);
  const [stale,setStale]=useState(false);
  const pending=useRef<Attempt|null>(null);
  const opened=useRef<number|undefined>(undefined);
  useEffect(()=>{
    if(initialShift===undefined||initialShift===opened.current) return;
    opened.current=initialShift;
    const match=items.find(item=>item.id===initialShift);
    if(!open||!match||match.reserved>=match.capacity||Date.parse(match.startsAt)<=now) {setStale(true);return;}
    setStale(false);setSelected(match);setBooking(undefined);setActionToken("");setError("");dialog.current?.showModal();
  },[initialShift,items,open,now]);
  async function book() {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      const data={action:"bookVolunteer",savePrivate,slug:selected.slug,shiftId:selected.id};
      const attempt=requestAttempt(data,pending.current);
      pending.current=attempt;
      const result=await api<{booking:VolunteerBooking;actionToken:string}>(data,undefined,attempt.key);
      if(pending.current===attempt) pending.current=null;
      setBooking(result.booking);
      setActionToken(result.actionToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa đăng ký được. Vui lòng thử lại.");
    } finally {
      router.refresh();
      setBusy(false);
    }
  }
  return <section className="panel" id="tinh-nguyen">
    <div className="shift-heading"><h2>Ca tình nguyện</h2><Link href="/lich-tinh-nguyen">Xem lịch chung</Link></div>
    {stale&&<p>Ca được gợi ý không còn nhận đăng ký. Bạn có thể chọn một ca khác nếu còn chỗ.</p>}
    {sharedShift!==undefined&&!items.some(shift=>shift.id===sharedShift)&&<p className="assistant-note">Không tìm thấy ca trong liên kết đã chia sẻ. Hãy xem lịch chung.</p>}
    <div className="volunteer-list">
      {items.map(shift=>{
        const remaining=shift.capacity-shift.reserved;
        const upcoming=Date.parse(shift.startsAt)>now;
        const available=open&&upcoming&&remaining>0;
        return <article className="shift-card" key={shift.id} id={`ca-${shift.id}`}>
          <h3>{shift.title}</h3>
          <p><CalendarDays size={17}/><time dateTime={shift.startsAt}>{vietnamTime(shift.startsAt)}</time></p>
          <p><MapPin size={17}/>{shift.location}</p>
          <div className="shift-actions"><span>{!upcoming?"Ca đã bắt đầu":open ? remaining>0 ? `Còn ${remaining}/${shift.capacity} chỗ` : "Đã đủ người" : "Đã ngừng đăng ký"}</span>
            {available&&<Share path={shiftSharePath(shift.slug,shift.id)} title={shift.title} label="Chia sẻ ca"/>}
            {available && <button type="button" className="button outline" onClick={()=>{
              if (busy) return;
              setSelected(shift);setBooking(undefined);setActionToken("");setError("");dialog.current?.showModal();
            }}>Chọn ca</button>}
          </div>
        </article>;
      })}
    </div>
    <dialog ref={dialog} className="dialog shift-sheet" onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>{save(false);setSelected(undefined)}} aria-labelledby={titleId}>
      <div className="dialog-head"><h2 id={titleId}>{booking ? booking.status==="booked"?"Đã giữ 1 chỗ":"Phiếu đã hủy giữ chỗ" : "Xác nhận ca tình nguyện"}</h2>
        <button type="button" disabled={busy} aria-label="Đóng" className="icon" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      {selected && <div className="ticket"><strong>{selected.title}</strong><span>{vietnamTime(selected.startsAt)}</span><span>{selected.location}</span></div>}
      {selected&&!booking&&<p>Đăng ký cho một người. Khi đến, hãy đưa mã phiếu cho người điểm danh.</p>}
      {selected&&!booking&&<SaveTicket key={String(selected?.id)} onChange={save}/>}
      {booking ? <>{booking.status==="booked"&&<><CalendarLink slug={booking.slug} shiftId={booking.shiftId}/></>}<ReceiptCodeActions key={booking.code} code={booking.code} kind="volunteer"/>
        <PrivateReceiptLink code={booking.code} actionToken={actionToken} label="Mở phiếu tình nguyện" hint="Giữ liên kết riêng để hủy ca trước giờ bắt đầu. Không chia sẻ liên kết này."/></> : <button className="button" type="button" disabled={busy} onClick={()=>void book()}>{busy?"Đang giữ chỗ…":"Xác nhận giữ 1 chỗ"}</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </dialog>
  </section>;
}
