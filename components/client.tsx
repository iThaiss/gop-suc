"use client";
import {SaveTicket} from "./member-tools";

import { createContext, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarDays, ClipboardPaste, Copy, Heart, Package, Search, Share2, Sparkles, UserRound, X } from "lucide-react";
import { FacebookShareButton } from "react-share";
import { MAX_DEMO_CASH, MIN_DEMO_CASH, money, vietnamTime, type Campaign, type CampaignImpact, type Need, type Receipt, type VolunteerBooking } from "../lib/domain";
import { parseReceiptLink, receiptAccessFromFragment, receiptPath } from "../lib/receipt-access";
import { ReceiptImpact } from "./receipt-impact";
import { PrivateReceiptLink } from "./private-receipt-link";
import { CalendarLink } from "./calendar-link";
import { ReceiptCodeActions, SavedReceipts } from "./saved-receipts";
import { requestAttempt, type Attempt } from "../lib/retry";
import { HandoffPoint } from "./handoff-point";

export async function api<T>(data: object | FormData, signal?: AbortSignal, key?:string): Promise<T> {
  const headers=new Headers();
  if(!(data instanceof FormData)) headers.set("Content-Type","application/json");
  if(key) headers.set("Idempotency-Key",key);
  let result:Response;
  let body;
  try {
    result=await fetch("/api/gopsuc",{method:"POST",signal,headers,body:data instanceof FormData?data:JSON.stringify(data)});
    body=await result.json();
  } catch(error) {
    if(signal?.aborted) throw error;
    throw new Error(key?"Chưa nhận được phản hồi. Hãy giữ nguyên nội dung và thử gửi lại.":"Chưa kết nối được với Góp Sức. Vui lòng thử lại.");
  }
  if (!result.ok) throw new Error(body.error ?? "Yêu cầu chưa thành công.");
  return body as T;
}
const getError = (error: unknown) => error instanceof Error ? error.message : "Vui lòng thử lại.";

export function Share({ path, title, label="Chia sẻ" }: {path:string;title:string;label?:string}) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [url,setUrl] = useState("");
  const [status,setStatus] = useState("");
  const [nativeAvailable,setNativeAvailable]=useState(false);
  const share = () => {
    setUrl(new URL(path,window.location.origin).href);
    setStatus("");
    setNativeAvailable(typeof navigator.share === "function");
    dialog.current?.showModal();
  };
  const nativeShare=async()=>{
    try { await navigator.share({title,url});dialog.current?.close(); }
    catch (err) { if (!(err instanceof DOMException && err.name==="AbortError")) setStatus("Vui lòng thử Facebook hoặc sao chép liên kết."); }
  };
  return <>
    <button type="button" className="button outline" onClick={share}><Share2 size={17} aria-hidden="true"/> {label}</button>
    <dialog ref={dialog} aria-labelledby={headingId} className="dialog">
      <div className="dialog-head"><h2 id={headingId}>Chia sẻ liên kết</h2><button type="button" className="icon" aria-label="Đóng" onClick={()=>dialog.current?.close()}><X/></button></div>
      <p>{title}</p>
      <label>Liên kết công khai<input value={url} readOnly onFocus={event=>event.currentTarget.select()}/></label>
      <div className="row"><button className="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);setStatus("Đã sao chép liên kết.");}catch{setStatus("Bạn có thể chọn và sao chép liên kết ở trên.");}}}><Copy size={16}/> Sao chép</button>{url && <FacebookShareButton url={url} className="button outline">Facebook</FacebookShareButton>}{nativeAvailable && <button className="button outline" onClick={nativeShare}>Ứng dụng khác</button>}</div>
      <small role="status">{status}</small>
    </dialog>
  </>;
}

function ReceiptView({ gift }: {gift:Receipt}) {
  return <div className="ticket"><strong>{gift.kind==="cash" ? money(gift.amount) : gift.status==="confirmed"?gift.needName:`${gift.amount} ${gift.unit} · ${gift.needName}`}</strong>
    <span className="receipt-state">{gift.status==="confirmed" ? gift.kind==="goods" ? `Đã nhận ${gift.actual} ${gift.unit}` : "Đã ghi nhận khoản ủng hộ" : gift.status==="cancelled" ? "Đã hủy hẹn" : gift.kind==="cash" ? "Đang chờ xác nhận" : "Đã đăng ký · chờ bàn giao"}</span>
    {gift.kind==="goods" && gift.status==="confirmed" && gift.actual!==null && gift.actual<gift.amount &&
      <small>Đã hẹn {gift.amount} {gift.unit}. Chỉ tính số thực nhận.</small>}
    {gift.kind==="goods"&&gift.status==="pending"&&<>
      {gift.point_revision!=null&&gift.handoff_revision!=null&&gift.point_revision!==gift.handoff_revision&&<p className="assistant-note">Điểm nhận hoặc giờ nhận đã thay đổi kể từ khi bạn đặt hẹn. Hãy xem hướng dẫn mới bên dưới.</p>}
      {gift.point_revision!=null&&gift.handoff_revision==null&&<small>Phiếu cũ · hãy đối chiếu điểm nhận hiện tại trước khi đi.</small>}
      <HandoffPoint point={gift} fallback={gift.handoff} compact/>
    </>}
    <ReceiptCodeActions key={gift.code} code={gift.code} kind={gift.kind}/>
  </div>;
}

type GivingControls = {
  campaign: Pick<Campaign,"slug"|"title"|"status">;
  available: Need[];
  open: (kind: "cash"|"goods", itemId?: number) => void;
};
const GivingContext = createContext<GivingControls | null>(null);

export function GiveActions() {
  const controls=useContext(GivingContext);
  if (!controls) return null;
  const {campaign,available,open}=controls;
  return <div className="give-actions">
    {campaign.status==="active" && <button type="button" className="button" onClick={()=>open("cash")}><Heart size={18}/> Góp tiền</button>}
    {campaign.status==="active" && available.length>0 && <button type="button" className="button outline" onClick={()=>open("goods")}><Package size={18}/> Góp hiện vật</button>}
    <Share path={`/chien-dich/${campaign.slug}`} title={campaign.title}/>
  </div>;
}

export function GiveNeedButton({id,name}: {id:number;name:string}) {
  const controls=useContext(GivingContext);
  if (!controls || !controls.available.some(item=>item.id===id)) return null;
  return <button type="button" className="button outline" aria-label={`Góp ${name.toLocaleLowerCase("vi")}`} onClick={()=>controls.open("goods",id)}>Góp món này</button>;
}

export function Give({allowTest,campaign, needs, initialNeed, initialAmount, initialCash, children}: {allowTest?:boolean;campaign:GivingControls["campaign"];needs:Need[];initialNeed?:number;initialAmount?:number;initialCash?:number|null;children:ReactNode}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const dialogTitle=useId();
  const router=useRouter();
  const [kind,setKind]=useState<"cash"|"goods">("cash");
  const [needId,setNeedId]=useState(initialNeed ?? needs[0]?.id ?? 0);
  const [amount,setAmount]=useState("50000");
  const [anonymous,setAnonymous]=useState(false);
  const [gift,setGift]=useState<Receipt>();
  const [qr,setQr]=useState<string>();
  const [actionToken,setActionToken]=useState<string|null>(null);
  const submitAttempt=useRef<Attempt|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [dialogOpen,setDialogOpen]=useState(false);
  const availableNeeds=campaign.status==="active" ? needs.filter(n=>n.target-n.received-n.pledged>0) : [];
  const [sepay,setSepay]=useState(false);
  const [memo,setMemo]=useState<string>();
  const selected=availableNeeds.find(n=>n.id===needId);
  const open=(next:"cash"|"goods", itemId?:number)=>{
    if (busy) return;
    if (next==="goods") setNeedId(itemId??availableNeeds[0]?.id??0);
    setKind(next);setSepay(false);setMemo(undefined);setAnonymous(false);setGift(undefined);setQr(undefined);setActionToken(null);setError("");setAmount(next==="cash"?"50000":"1");
    dialog.current?.showModal();
    setDialogOpen(true);
  };
  const directNeed=useRef<string | undefined>(undefined);
  const directCash=useRef<number|null|undefined>(undefined);
  useEffect(()=>{
    if(initialCash===undefined||initialCash===directCash.current||campaign.status!=="active") return;
    directCash.current=initialCash;
    setKind("cash");setAmount(initialCash===null?"":String(initialCash));setGift(undefined);setQr(undefined);setActionToken(null);setError("");
    dialog.current?.showModal();setDialogOpen(true);
  },[initialCash,campaign.status]);
  useEffect(()=>{
    const key=[initialNeed,initialAmount].join(":");
    if (initialCash!==undefined || !initialNeed || directNeed.current===key || campaign.status!=="active") return;
    const item=needs.find(item=>item.id===initialNeed);
    if (!item) return;
    const remaining=item.target-item.received-item.pledged;
    if (remaining<=0) return;
    directNeed.current=key;
    setNeedId(initialNeed);setKind("goods");setAmount(String(Math.min(initialAmount??1,remaining)));setGift(undefined);setQr(undefined);setActionToken(null);setError("");
    dialog.current?.showModal();
    setDialogOpen(true);
  },[initialNeed,initialAmount,initialCash,campaign.status,needs]);
  const pendingCode=dialogOpen && gift?.kind==="cash" && gift.status==="pending" ? gift.code : undefined;
  useEffect(()=>{
    if (!pendingCode) return;
    const controller=new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const result=await api<{gift:Receipt}>({action:"lookup",code:pendingCode},controller.signal);
        if (controller.signal.aborted) return;
        if (result.gift.status==="confirmed") {
          setGift(result.gift);
          router.refresh();
          return;
        }
      } catch {
        // The donor can still confirm manually after a brief network failure.
      }
      if (!controller.signal.aborted) timer=setTimeout(check,3000);
    }
    timer=setTimeout(check,3000);
    return ()=>{ controller.abort();clearTimeout(timer); };
  },[pendingCode,router]);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");
    const form=new FormData(event.currentTarget);
    const enteredName=String(form.get("name")??"").trim();
    const hideName=anonymous||!enteredName;
    try {
      const data={action:"contribute",savePrivate:form.has("savePrivate"),sepay:kind==="cash"&&sepay||undefined,slug:campaign.slug,kind,amount:Number(amount),needId:kind==="goods"?selected?.id:undefined,
        pointRevision:kind==="goods"&&selected?selected.point_revision??0:undefined,anonymous:hideName,name:hideName?undefined:enteredName,note:form.get("note")??undefined};
      const attempt=requestAttempt(data,submitAttempt.current);
      submitAttempt.current=attempt;
      const result=await api<{gift:Receipt;memo?:string;qr:string|null;actionToken:string|null}>(data,undefined,attempt.key);
      if(submitAttempt.current===attempt) submitAttempt.current=null;
      setGift(result.gift);setMemo(result.memo);setQr(result.qr??undefined);setActionToken(result.actionToken);router.refresh();
    } catch (err) {setError(getError(err));} finally {setBusy(false);}
  }
  async function confirm() {
    if (!gift || !actionToken) return;
    setBusy(true);setError("");
    try { const r=await api<{receipt:Receipt}>({action:"confirm",code:gift.code,actionToken});setGift(r.receipt);router.refresh(); }
    catch(err){setError(getError(err));}finally{setBusy(false);}
  }
  return <GivingContext.Provider value={{campaign,available:availableNeeds,open}}>
    {children}
    <dialog ref={dialog} className="dialog give-sheet" onCancel={e=>{if(busy)e.preventDefault()}} aria-labelledby={dialogTitle} onClose={()=>setDialogOpen(false)}>
      <div className="dialog-head"><h2 id={dialogTitle} aria-live="polite">{gift?.kind==="goods"?"Đã đặt hẹn":gift?.status==="confirmed" ? "Cảm ơn bạn" : kind==="cash" ? "Góp tiền" : "Đăng ký góp hiện vật"}</h2><button type="button" disabled={busy} className="icon" onClick={()=>dialog.current?.close()} aria-label="Đóng"><X/></button></div>
      <p className="giving-to">{campaign.title}</p>
      {gift ? <>
        <ReceiptView gift={gift}/>
        {gift.kind==="cash" && gift.status==="pending" ? <div className="qr">
          {memo?<><strong>SePay · Test Mode</strong><p>Nhập đúng số tiền và nội dung trong SePay Test Mode.</p><code>{memo}</code><p>Đang chờ SePay xác nhận…</p></>:<>
          {qr && <img width="210" height="210" src={qr} alt="Mã QR xác nhận đóng góp"/>}
          <p>Quét mã QR hoặc bấm xác nhận bên dưới.</p>
          <button className="button" onClick={confirm} disabled={busy||!actionToken}>Xác nhận thanh toán</button>
          {actionToken&&<PrivateReceiptLink code={gift.code} actionToken={actionToken} label="Mở phiếu để xác nhận"/>}</>}
        </div> : <div className="row"><a className="button" href={`/tra-cuu?ma=${gift.code}`}>Mở phiếu và theo dõi</a><Share path={`/chien-dich/${campaign.slug}`} title={campaign.title}/></div>}
      </> : <form className="form" onSubmit={submit}>
        {kind==="cash" ? <>
          <small className="test-hint">Môi trường thử nghiệm · Xác nhận nhanh không trừ tiền.</small>
          <div className="quick">{[20000,50000,100000,200000,500000].map(n=><button key={n} type="button" aria-pressed={Number(amount)===n} onClick={()=>setAmount(String(n))}>{n/1000}k</button>)}</div>
          <label>Số tiền (₫)<input inputMode="numeric" placeholder="Nhập số tiền khác" type="number" min={MIN_DEMO_CASH} max={MAX_DEMO_CASH} value={amount} onChange={e=>setAmount(e.target.value)} required/></label>
          {!anonymous && <label>Tên hiển thị (để trống nếu muốn ẩn danh)<input name="name" maxLength={60} placeholder="Ví dụ: Nguyễn Văn A"/></label>}
          <label className="check"><input type="checkbox" checked={anonymous} onChange={e=>setAnonymous(e.target.checked)}/> Ẩn tên trên trang công khai</label>
          <label>Lời nhắn công khai (không bắt buộc)<textarea rows={2} name="note" maxLength={240} placeholder="Lời chúc hoặc nhắn gửi tới chiến dịch…"/></label>
          {allowTest&&<details className="sepay-opt"><summary>Tùy chọn thanh toán qua SePay</summary><label className="check"><input type="checkbox" checked={sepay} onChange={e=>setSepay(e.target.checked)}/> Tạo mã chuyển khoản SePay Test Mode</label></details>}
        </> : <>
          <label>Hiện vật<select value={selected?.id??0} onChange={e=>{setNeedId(Number(e.target.value));setAmount("1");}}>{!selected&&<option value={0}>Chọn một hiện vật còn nhận</option>}{availableNeeds.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select></label>
          {selected && <><label>Số lượng ({selected.unit})<input type="number" min={1} max={selected.target-selected.received-selected.pledged} value={amount} onChange={e=>setAmount(e.target.value)} required/></label><p>Còn nhận hẹn {selected.target-selected.received-selected.pledged} {selected.unit}.</p><HandoffPoint point={selected} fallback={selected.handoff} compact/></>}
        </>}
        <SaveTicket/>
        <button className="button" disabled={busy || (kind==="goods" && !selected)}>{busy?"Đang xử lý…":kind==="cash"?sepay?"Tạo phiếu SePay":Number(amount)>=MIN_DEMO_CASH&&Number(amount)<=MAX_DEMO_CASH?"Tạo phiếu · "+money(Number(amount)):"Tạo phiếu QR":"Đăng ký bàn giao"}</button>
      </form>}
      {error && <p className="error" role="alert">{error}</p>}
    </dialog>
  </GivingContext.Provider>;
}

export function Lookup({initialCode,sampleCode,loggedIn=false}: {initialCode:string;sampleCode?:string;loggedIn?:boolean}) {
  const [code,setCode]=useState(initialCode);
  const [gift,setGift]=useState<Receipt>();
  const [booking,setBooking]=useState<VolunteerBooking>();
  const [impact,setImpact]=useState<CampaignImpact | null>();
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [access,setAccess]=useState<{code:string;token:string}>();
  const pasted=useRef<{code:string;token:string}|null>(null);
  const lastLinkAccess=useRef<{code:string;token:string}|null>(null);
  type LookupResult = {gift?:Receipt;booking?:VolunteerBooking;impact:CampaignImpact | null};
  useEffect(()=>{
    setCode(initialCode);setStatus("");setError("");setGift(undefined);setBooking(undefined);setImpact(undefined);
    pasted.current=null;
    if (!/^[a-f0-9]{32}$/.test(initialCode)){setBusy(false);return;}
    const fragment=window.location.hash;
    const token=receiptAccessFromFragment(fragment);
    if (token) {
      const current={code:initialCode,token};
      lastLinkAccess.current=current;
      setAccess(current);
      try {sessionStorage.setItem(`gopsuc-access:${initialCode}`,token);} catch {}
    } else if (lastLinkAccess.current?.code===initialCode) {
      setAccess(lastLinkAccess.current);
    } else {
      setAccess(savedReceiptAccess(initialCode));
    }
    if (fragment.startsWith("#k=")) window.history.replaceState(window.history.state,"",receiptPath(initialCode));
    const controller=new AbortController();
    setBusy(true);
    api<LookupResult>({action:"lookup",code:initialCode,withImpact:true},controller.signal)
      .then(result=>{ if (!controller.signal.aborted) {setGift(result.gift);setBooking(result.booking);setImpact(result.impact);} })
      .catch(err=>{ if (!controller.signal.aborted) setError(getError(err)); })
      .finally(()=>{ if (!controller.signal.aborted) setBusy(false); });
    return ()=>controller.abort();
  },[initialCode]);
  function applyRawInput(raw:string):string|null {
    const text=raw.trim();
    const link=parseReceiptLink(text,location.origin);
    if(link){
      pasted.current=link.token?{code:link.code,token:link.token}:null;
      setCode(link.code);setError("");setStatus(link.token?"Đã nhận liên kết riêng. Bấm Tra cứu để mở phiếu.":"");
      setBooking(undefined);setGift(undefined);setImpact(undefined);
      return link.code;
    }
    if(text.includes("://")||text.includes("#k=")){
      setError("Hãy dùng đúng liên kết phiếu của Góp Sức hoặc mã phiếu 32 ký tự.");
      return null;
    }
    const clean=text.toLowerCase();
    pasted.current=null;setStatus("");setError("");setCode(clean);
    setBooking(undefined);setGift(undefined);setImpact(undefined);
    return clean;
  }
  async function process(confirm=false,overrideCode?:string) {
    setBusy(true);setError("");setStatus("");
    if (!confirm) {setGift(undefined);setBooking(undefined);setImpact(undefined);}
    try {
      if (confirm && gift && access?.code===gift.code) {
        const r=await api<{receipt:Receipt;duplicate:boolean}>({action:"confirm",code:gift.code,actionToken:access.token});
        setGift(r.receipt);setStatus(r.duplicate?"Giao dịch đã được ghi nhận trước đó.":"Đã ghi nhận khoản ủng hộ.");
        setImpact(undefined);
        const latest=await api<LookupResult>({action:"lookup",code:gift.code,withImpact:true}).catch(()=>null);
        setImpact(latest?.impact);
      } else {
        const requested=(overrideCode??code).trim().toLowerCase();
        if(!requested) throw new Error("Hãy dán mã phiếu 32 ký tự hoặc liên kết phiếu cần tra cứu.");
        if(!/^[a-f0-9]{32}$/.test(requested))throw new Error(`Mã phiếu gồm đúng 32 ký tự chữ và số a–f (hiện tại: ${requested.length}/32 ký tự).`);
        if(pasted.current?.code===requested){
          lastLinkAccess.current=pasted.current;
          pasted.current=null;
        }
        setAccess(lastLinkAccess.current?.code===requested ? lastLinkAccess.current : savedReceiptAccess(requested));
        const result=await api<LookupResult>({action:"lookup",code:requested,withImpact:true});
        setGift(result.gift);setBooking(result.booking);setImpact(result.impact);
      }
    }catch(err){setError(getError(err));}finally{setBusy(false);}
  }
  const trimmed=code.trim();
  const validFormat=/^[a-fA-F0-9]{32}$/.test(trimmed);
  return <>
    <form className="form ticket-search" noValidate onSubmit={event=>{event.preventDefault();void process();}}>
      <div className="lookup-label-row">
        <label htmlFor="lookup-code-input">Mã phiếu hoặc liên kết</label>
        <span className={validFormat?"lookup-count ok":"lookup-count"}>{validFormat?"✓ Đúng định dạng 32 ký tự":trimmed?`${trimmed.length}/32 ký tự`:"Mã gồm 32 ký tự (0–9, a–f)"}</span>
      </div>
      <div className="lookup-bar">
        <div className="lookup-input-wrap">
          <Search size={18} aria-hidden="true" className="lookup-icon"/>
          <input id="lookup-code-input" placeholder="Dán mã 32 ký tự hoặc đường dẫn /tra-cuu?ma=…" disabled={busy} value={code}
            onPaste={event=>{
              const text=event.clipboardData.getData("text").trim();
              const link=parseReceiptLink(text,location.origin);
              if(link||text.includes("://")||text.includes("#k=")){
                event.preventDefault();
                applyRawInput(text);
              }
            }}
            onChange={e=>{pasted.current=null;setStatus("");setError("");setCode(e.target.value);setGift(undefined);setBooking(undefined);setImpact(undefined)}}
            autoComplete="off" spellCheck={false}/>
          {code ? <button type="button" className="lookup-tool" aria-label="Xóa mã đã nhập" disabled={busy} onClick={()=>{pasted.current=null;setCode("");setError("");setStatus("");setGift(undefined);setBooking(undefined);setImpact(undefined);}}><X size={16}/></button>
            : <button type="button" className="lookup-tool paste" disabled={busy} onClick={async()=>{
                try {
                  const clip=await navigator.clipboard.readText();
                  if(!clip.trim()){setError("Bộ nhớ tạm đang trống. Hãy sao chép mã phiếu trước.");return;}
                  const parsed=applyRawInput(clip);
                  if(parsed&&/^[a-f0-9]{32}$/.test(parsed)) void process(false,parsed);
                } catch {
                  setError("Trình duyệt chưa cho phép đọc bộ nhớ tạm. Hãy nhấn Ctrl+V vào ô nhập.");
                }
              }}><ClipboardPaste size={15} aria-hidden="true"/> Dán</button>}
        </div>
        <button disabled={busy} className="button lookup-submit">{busy?"Đang tìm…":"Tra cứu"}</button>
      </div>
      <div className="lookup-hints">
        <span>Mã được cấp ngay sau khi góp tiền, đặt hẹn hiện vật hoặc giữ chỗ ca tình nguyện.</span>
        {sampleCode&&sampleCode!==trimmed.toLowerCase()&&<button type="button" className="sample-ticket-btn" disabled={busy} onClick={()=>{setCode(sampleCode);setError("");setStatus("Đang xem phiếu mẫu có sẵn trên hệ thống (chế độ chỉ xem).");void process(false,sampleCode);}}><Sparkles size={14} aria-hidden="true"/> Xem thử phiếu mẫu</button>}
      </div>
      {error && <div className="lookup-feedback error-box" role="alert"><p className="error">{error}</p><small>Mẹo: Bạn có thể dán nguyên đường dẫn phiếu đã lưu hoặc mở mục <b>{loggedIn?"Của tôi":"Khám phá"}</b> bên dưới.</small></div>}
      {status && <p className="lookup-status" role="status">{status}</p>}
    </form>
    {gift && <><ReceiptView gift={gift}/>{gift.kind==="cash" && gift.status==="pending" && (access?.code===gift.code ? <button className="button" disabled={busy} onClick={()=>void process(true)}>Xác nhận thanh toán</button> : <p>Phiếu chỉ xem. Hãy quét QR riêng hoặc mở liên kết thao tác đã lưu để xác nhận.</p>)}</>}
    {booking?.status==="cancelled"&&<a className="button outline" href="/lich-tinh-nguyen">Tìm ca khác</a>}
    {booking && <><div className="ticket"><strong>{booking.title}</strong><span>{vietnamTime(booking.startsAt)} · {booking.location}</span><span>{booking.checked_in_at?`Đã điểm danh · ${vietnamTime(booking.checked_in_at)}`:booking.status==="booked"?"Đã giữ 1 chỗ":"Đã hủy giữ chỗ"}</span><ReceiptCodeActions key={booking.code} code={booking.code} kind="volunteer"/></div>
      {booking.status==="booked"&&!booking.checked_in_at&&Date.parse(booking.startsAt)>Date.now()&&<CalendarLink slug={booking.slug} shiftId={booking.shiftId}/>}
      <a href={`/chien-dich/${booking.slug}#tinh-nguyen`}>Xem ca trên trang chiến dịch</a>
      {booking.status==="booked" && !booking.checked_in_at && Date.parse(booking.startsAt)>Date.now() && (access?.code===booking.code ? <details className="cancel-booking"><summary>Hủy giữ chỗ</summary><p>Chỗ này sẽ được mở lại cho người khác.</p><button type="button" className="button outline" disabled={busy} onClick={async()=>{
        setBusy(true);setError("");setStatus("");
        try {
          const result=await api<{booking:VolunteerBooking}>({action:"cancelVolunteer",code:booking.code,actionToken:access.token});
          setBooking(result.booking);setStatus("Đã hủy giữ chỗ. Nếu đã thêm ca vào lịch, bạn nhớ xóa sự kiện đó nhé.");
        } catch(err) {setError(getError(err));} finally {setBusy(false);}
      }}>Xác nhận hủy</button></details> : <p>Phiếu chỉ xem. Mở liên kết thao tác đã lưu nếu bạn cần hủy giữ chỗ.</p>)}
    </>}
    {impact ? <ReceiptImpact impact={impact}/> : gift && <a href={`/chien-dich/${gift.slug}#nhat-ky`}>Xem nhật ký chiến dịch</a>}
    <SavedReceipts currentCode={gift?.code??booking?.code}/>
    {!gift&&!booking&&<section className="lookup-guide" aria-label="Cách nhận mã phiếu">
      <h2>Chưa có mã phiếu? Tạo hoặc mở lại nhanh</h2>
      <div className="lookup-ways">
        <Link href="/?cach=tien#chien-dich" className="lookup-way"><span><Heart size={18} aria-hidden="true"/></span><div><strong>Phiếu góp tiền</strong><small>Chọn chiến dịch, tạo QR và nhận mã theo dõi thu chi</small></div></Link>
        <Link href="/?cach=hien-vat#chien-dich" className="lookup-way"><span><Package size={18} aria-hidden="true"/></span><div><strong>Phiếu hẹn hiện vật</strong><small>Đăng ký món đồ còn thiếu và xem điểm bàn giao</small></div></Link>
        <Link href="/lich-tinh-nguyen" className="lookup-way"><span><CalendarDays size={18} aria-hidden="true"/></span><div><strong>Phiếu tình nguyện</strong><small>Giữ chỗ ca sắp mở, tải lịch .ics và điểm danh</small></div></Link>
      </div>
      <div className="lookup-account-tip">
        <UserRound size={17} aria-hidden="true"/>
        <span>{loggedIn?"Bạn đang đăng nhập — các phiếu đã tích “Lưu phiếu riêng” nằm trong mục ":"Đã từng lưu phiếu vào tài khoản cá nhân? Mở mục "}</span>
        <Link href="/tai-khoan">{loggedIn?"Của tôi →":"Đăng nhập để xem →"}</Link>
      </div>
    </section>}
  </>;
}

function savedReceiptAccess(code:string) {
  if (!/^[a-f0-9]{32}$/.test(code)) return undefined;
  try {
    const token=sessionStorage.getItem(`gopsuc-access:${code}`);
    if (token && /^[a-f0-9]{64}$/.test(token)) return {code,token};
  } catch {}
}
