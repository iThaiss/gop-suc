"use client";

import Link from "next/link";
import { useEffect,useRef,type FormEvent } from "react";
import { RotateCcw,Send,Sparkles } from "lucide-react";
import { chatTextLimit,chatTurnLimit } from "../lib/chat";

const examples=[
  {label:"Góp hiện vật",query:"Mình có 15 bộ dụng cụ học tập ở Quảng Nam"},
  {label:"Tìm ca tình nguyện",query:"Mình muốn phụ đóng gói ở Quảng Nam"},
  {label:"Cách góp tiền",query:"Mã QR có chuyển tiền thật không?"},
];
import {useChatSession} from "./chat-session";

export function ChatAssistant({available,compact=false}:{available:boolean;compact?:boolean}) {
  const {history,setHistory,draft,setDraft,enabled,setEnabled,busy,setBusy,nextId,active}=useChatSession();
  const list=useRef<HTMLDivElement>(null);
  const input=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    const log=list.current;
    if(log)log.scrollTop=busy?log.scrollHeight:Math.max(0,log.scrollHeight-(log.lastElementChild?.clientHeight??0)-12);
  },[history,busy]);

  async function submit(value:string,retry=false) {
    const question=value.trim();
    if(active.current||!question)return;
    const ai=available&&enabled;
    const recent=history.filter(turn=>turn.reply&&turn.ai===ai).slice(-(chatTurnLimit-1));
    const prior=recent.map(turn=>turn.question);
    const previous=ai?recent.slice(-3).map(turn=>turn.reply!.text.slice(0,2400)):[];
    const context=prior.slice(-(chatTurnLimit-1)).concat(question);
    const id=nextId.current++;
    active.current=true;setBusy(true);setDraft("");
    setHistory(previous=>[...(retry?previous.slice(0,-1):previous),{id,question,ai}]);
    try {
      const response=await fetch("/api/tro-ly",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({turns:context,useAi:ai,previous}),signal:AbortSignal.timeout(25_000)});
      const reply=await response.json();
      if(!response.ok) throw new Error(reply.error??"Chưa có phản hồi.");
      setHistory(previous=>previous.map(turn=>turn.id===id?{...turn,reply}:turn));
    } catch(error) {
      setHistory(previous=>previous.map(turn=>turn.id===id?{...turn,error:error instanceof DOMException&&error.name==="TimeoutError"?"Phản hồi quá lâu. Bạn có thể thử lại hoặc chọn Tra nhanh.":error instanceof TypeError?"Mất kết nối. Kiểm tra mạng rồi thử lại.":error instanceof Error?error.message:"Không kết nối được."}:turn));
    } finally {active.current=false;setBusy(false);}
  }

  return <div className="panel chat-panel">
    <div className="chat-options">{available?<div className="chat-mode" role="group" aria-label="Chế độ trò chuyện">
        <button type="button" aria-pressed={enabled} aria-describedby="chat-privacy" disabled={busy} onClick={()=>{setEnabled(true);input.current?.focus()}}><Sparkles size={15}/>Dùng AI</button>
        <button type="button" aria-pressed={!enabled} disabled={busy} onClick={()=>setEnabled(false)}>Tra nhanh</button>
      </div>:<strong>Tra nhanh</strong>}
      <button type="button" className="button outline" disabled={busy||(!history.length&&!draft)} onClick={()=>{setHistory([]);setDraft("");input.current?.focus();}}><RotateCcw size={16} aria-hidden="true"/> Bắt đầu lại</button>
    </div>
    <div className="chat-transcript" ref={list} role="log" aria-label="Cuộc trò chuyện" aria-relevant="additions text">
      {!history.length&&<div className="chat-answer"><p>{enabled?"Bạn muốn so sánh các chiến dịch hay tìm nơi nhận một món đồ?":"Bạn muốn tìm nơi nhận đồ, góp tiền hay đăng ký một ca tình nguyện?"}</p>
        {!history.length&&<div className="chat-examples">{(enabled?[{label:"So sánh chiến dịch",query:"So sánh các chiến dịch đang mở giúp mình."},{label:"Mình có 100k",query:"Mình có 100k thì nên góp vào đâu, vì sao?"},{label:"Tạo chiến dịch",query:"Mình tạo chiến dịch như thế nào?"}]:examples).map(example=><button key={example.label} type="button" className="button outline" onClick={()=>void submit(example.query)}>{example.label}</button>)}</div>}</div>}
      {history.map((turn,index)=><div key={turn.id} className="chat-turn">
        <div className="chat-question"><p>{turn.question}</p></div>
        {turn.reply&&<div className="chat-answer"><small>{turn.reply.source==="ai"?"AI":"Góp Sức"}</small>
          <p>{turn.reply.text}</p>{turn.reply.notice&&<p className="chat-notice">{turn.reply.notice}</p>}
          {turn.reply.cards.length>0&&<ul className="chat-results">{turn.reply.cards.map(card=><li key={card.href}><Link href={card.href}><strong>{card.title}{card.title===card.label?" →":""}</strong>{card.detail&&<span>{card.detail}</span>}{card.title!==card.label&&<span className="chat-action">{card.label} →</span>}</Link></li>)}</ul>}
        </div>}
        {turn.error&&<div className="chat-answer"><p className="error" role="alert">{turn.error}</p>{index===history.length-1&&<button type="button" disabled={busy} className="button outline" onClick={()=>void submit(turn.question,true)}>Thử lại</button>}</div>}
      </div>)}
      {busy&&<div className="chat-answer typing"><p role="status">Đang trả lời…</p></div>}
    </div>
    <form className="chat-form form" onSubmit={(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();void submit(draft);}}>
      <p id="chat-privacy" className="chat-privacy">{available?"Khi bật AI, 5 câu hỏi và 3 trả lời gần nhất được gửi tới OpenRouter. Không gửi mã phiếu.":"Không nhập thông tin riêng tư hoặc mã phiếu."}{!compact&&" Lịch sử không được lưu vào tài khoản."}</p>
      <label><span>Nhập câu hỏi</span><textarea ref={input} value={draft} onChange={event=>setDraft(event.target.value)} maxLength={chatTextLimit} rows={compact?1:2} placeholder={enabled?"Nhắn cho AI…":"Tìm nhanh trong Góp Sức…"} onKeyDown={event=>{if(!event.nativeEvent.isComposing&&!event.shiftKey&&event.key==="Enter"){event.preventDefault();void submit(draft);}}}/></label>
      <button className="button" disabled={busy||!draft.trim()}><Send size={17} aria-hidden="true"/> {busy?"Đang xử lý…":"Gửi"}</button>
    {compact&&<Link className="more-tools" href="/tro-ly">Mở rộng cuộc trò chuyện →</Link>}
    </form>
  </div>;
}
