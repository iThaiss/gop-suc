"use client";

import Link from "next/link";
import { useEffect,useRef,type FormEvent } from "react";
import { RotateCcw,Send,Sparkles } from "lucide-react";
import { chatTextLimit,chatTurnLimit } from "../lib/chat";

const examples=[
  {label:"So sánh chiến dịch",query:"So sánh các chiến dịch đang mở giúp mình."},
  {label:"Góp hiện vật",query:"Mình có 15 bộ dụng cụ học tập ở Quảng Nam"},
  {label:"Tìm ca tình nguyện",query:"Hiện có những ca tình nguyện nào đang mở?"},
  {label:"Mình có 100k",query:"Mình có 100k thì nên góp vào đâu, vì sao?"},
];
import {useChatSession} from "./chat-session";

export function ChatAssistant({available,compact=false}:{available:boolean;compact?:boolean}) {
  const {history,setHistory,draft,setDraft,busy,setBusy,nextId,active}=useChatSession();
  const list=useRef<HTMLDivElement>(null);
  const input=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    const log=list.current;
    if(log)log.scrollTop=busy?log.scrollHeight:Math.max(0,log.scrollHeight-(log.lastElementChild?.clientHeight??0)-12);
  },[history,busy]);

  async function submit(value:string,retry=false) {
    const question=value.trim();
    if(active.current||!question)return;
    const ai=available;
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
      setHistory(previous=>previous.map(turn=>turn.id===id?{...turn,error:error instanceof DOMException&&error.name==="TimeoutError"?"Phản hồi quá lâu. Bạn hãy thử lại nhé.":error instanceof TypeError?"Mất kết nối. Kiểm tra mạng rồi thử lại.":error instanceof Error?error.message:"Không kết nối được."}:turn));
    } finally {active.current=false;setBusy(false);}
  }

  return <div className="panel chat-panel">
    <div className="chat-options">
      <strong className="chat-ai-badge"><Sparkles size={15} aria-hidden="true"/> {compact?"Trợ lý AI":"Hỏi đáp cùng AI"}</strong>
      <button type="button" className="button outline" disabled={busy||(!history.length&&!draft)} onClick={()=>{setHistory([]);setDraft("");input.current?.focus();}}><RotateCcw size={16} aria-hidden="true"/> Bắt đầu lại</button>
    </div>
    <div className="chat-transcript" ref={list} role="log" aria-label="Cuộc trò chuyện" aria-relevant="additions text">
      {!history.length&&<div className="chat-answer"><p>Bạn muốn tìm chiến dịch phù hợp, góp hiện vật hay đăng ký ca tình nguyện?</p>
        <div className="chat-examples">{examples.map(example=><button key={example.label} type="button" className="button outline" onClick={()=>void submit(example.query)}>{example.label}</button>)}</div></div>}
      {history.map((turn,index)=><div key={turn.id} className="chat-turn">
        <div className="chat-question"><p>{turn.question}</p></div>
        {turn.reply&&<div className="chat-answer"><small>Trợ lý AI</small>
          <p>{turn.reply.text}</p>{turn.reply.notice&&<p className="chat-notice">{turn.reply.notice}</p>}
          {turn.reply.cards.length>0&&<ul className="chat-results">{turn.reply.cards.map(card=><li key={card.href}><Link href={card.href}><strong>{card.title}{card.title===card.label?" →":""}</strong>{card.detail&&<span>{card.detail}</span>}{card.title!==card.label&&<span className="chat-action">{card.label} →</span>}</Link></li>)}</ul>}
        </div>}
        {turn.error&&<div className="chat-answer"><p className="error" role="alert">{turn.error}</p>{index===history.length-1&&<button type="button" disabled={busy} className="button outline" onClick={()=>void submit(turn.question,true)}>Thử lại</button>}</div>}
      </div>)}
      {busy&&<div className="chat-answer typing"><p role="status">Đang trả lời…</p></div>}
    </div>
    <form className="chat-form form" onSubmit={(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();void submit(draft);}}>
      <div className="chat-composer">
        <textarea ref={input} aria-label="Nhập câu hỏi" value={draft} onChange={event=>setDraft(event.target.value)} maxLength={chatTextLimit} rows={1} placeholder="Hỏi trợ lý AI về chiến dịch, hiện vật hoặc ca tình nguyện…" onKeyDown={event=>{if(!event.nativeEvent.isComposing&&!event.shiftKey&&event.key==="Enter"){event.preventDefault();void submit(draft);}}}/>
        <button className="button" disabled={busy||!draft.trim()} aria-label="Gửi câu hỏi"><Send size={17} aria-hidden="true"/>{!compact&&<span>{busy?"Đang gửi…":"Gửi"}</span>}</button>
      </div>
      {compact&&<Link className="more-tools" href="/tro-ly">Mở toàn màn hình →</Link>}
    </form>
  </div>;
}
