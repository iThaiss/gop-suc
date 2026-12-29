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
import { pointLabel } from "../lib/point-label";
import { shiftSharePath, vietnamTime, type VolunteerBooking, type VolunteerShift } from "../lib/domain";

const capFirst=(s:string)=>s?s.charAt(0).toUpperCase()+s.slice(1):s;

export function VolunteerShifts({items,open,initialShift,sharedShift,now,campaignTitle}: {items:VolunteerShift[];open:boolean;initialShift?:number;sharedShift?:number;now:number;campaignTitle?:string}) {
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
    <div className="shift-heading"><h2>Ca tình nguyện</h2><Link href="/lich-tinh-nguyen">Xem lịch chung →</Link></div>
    {stale&&<p>Ca được gợi ý không còn nhận đăng ký. Bạn có thể chọn một ca khác nếu còn chỗ.</p>}
    {sharedShift!==undefined&&!items.some(shift=>shift.id===sharedShift)&&<p className="assistant-note">Không tìm thấy ca trong liên kết đã chia sẻ. Hãy xem lịch chung.</p>}
    <div className="volunteer-list">
      {items.map(shift=>{
        const remaining=shift.capacity-shift.reserved;
        const upcoming=Date.parse(shift.startsAt)>now;
        const available=open&&upcoming&&remaining>0;
        const cleanTitle=capFirst(shift.title);
        return <article className="shift-card" key={shift.id} id={`ca-${shift.id}`}>
          <h3>{cleanTitle}</h3>
          <p><CalendarDays size={17}/><time dateTime={shift.startsAt}>{vietnamTime(shift.startsAt)}</time></p>
          <p><MapPin size={17}/>{pointLabel(shift.location)}</p>
          <div className="shift-actions"><span>{!upcoming?"Ca đã bắt đầu":open ? remaining>0 ? `Còn ${remaining}/${shift.capacity} chỗ` : "Đã đủ người" : "Đã ngừng đăng ký"}</span>
            <div className="row">
              {available&&<Share path={shiftSharePath(shift.slug,shift.id)} title={cleanTitle} label="Chia sẻ ca"/>}
              {available && <button type="button" className="button" onClick={()=>{
                if (busy) return;
                setSelected(shift);setBooking(undefined);setActionToken("");setError("");dialog.current?.showModal();
              }}>Đăng ký ca</button>}
            </div>
          </div>
        </article>;
      })}
    </div>
    <dialog ref={dialog} className="dialog shift-sheet" onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>{save(false);setSelected(undefined)}} aria-labelledby={titleId}>
      <div className="dialog-head"><h2 id={titleId}>{booking ? booking.status==="booked"?"Đã giữ 1 chỗ thành công":"Phiếu đã hủy giữ chỗ" : "Xác nhận ca tình nguyện"}</h2>
        <button type="button" disabled={busy} aria-label="Đóng" className="icon" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      {campaignTitle&&<p className="giving-to">{campaignTitle}</p>}
      {selected && <div className="ticket shift-ticket-preview"><strong>{capFirst(selected.title)}</strong><span><CalendarDays size={15} aria-hidden="true"/> {vietnamTime(selected.startsAt)}</span><span><MapPin size={15} aria-hidden="true"/> {pointLabel(selected.location)} · Còn {selected.capacity-selected.reserved}/{selected.capacity} chỗ</span></div>}
      {selected&&!booking&&<ol className="shift-steps">
        <li><b>Giữ 1 chỗ nhanh</b> — Hệ thống cấp ngay mã phiếu riêng (không cần để lại số điện thoại công khai).</li>
        <li><b>Lưu lịch &amp; mã phiếu</b> — Tải tệp lịch (.ics) hoặc lưu phiếu trên trình duyệt / tài khoản.</li>
        <li><b>Điểm danh tại điểm hẹn</b> — Đưa mã phiếu cho điều phối viên khi đến nhận việc.</li>
      </ol>}
      {selected&&!booking&&<SaveTicket key={String(selected?.id)} onChange={save}/>}
      {booking ? <>{booking.status==="booked"&&<><CalendarLink slug={booking.slug} shiftId={booking.shiftId}/></>}<ReceiptCodeActions key={booking.code} code={booking.code} kind="volunteer"/>
        <PrivateReceiptLink code={booking.code} actionToken={actionToken} label="Mở phiếu tình nguyện" hint="Giữ liên kết riêng để hủy ca trước giờ bắt đầu. Không chia sẻ liên kết này."/></> : <div className="row shift-modal-actions"><button type="button" className="button outline" disabled={busy} onClick={()=>dialog.current?.close()}>Để sau</button><button className="button" type="button" disabled={busy} onClick={()=>void book()}>{busy?"Đang giữ chỗ…":"Xác nhận giữ 1 chỗ"}</button></div>}
      {error && <p className="error" role="alert">{error}</p>}
    </dialog>
  </section>;
}
