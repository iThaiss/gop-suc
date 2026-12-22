"use client";
import {useRef,useEffect,useState} from "react";
import {usePathname} from "next/navigation";
import {MessagesSquare,X} from "lucide-react";
import dynamic from "next/dynamic";
const Chat=dynamic(()=>import("./chat-assistant").then(m=>m.ChatAssistant),{loading:()=> <p role="status">Đang mở trò chuyện…</p>});

export function ChatDock({available}:{available:boolean}){
  const path=usePathname();
  const ref=useRef<HTMLDialogElement>(null);
  const [started,start]=useState(false);
  useEffect(()=>{ref.current?.close()},[path]);
  if(path==="/tro-ly"||path.startsWith("/quan-tri"))return null;
  return <>
    <button className="bubble" aria-label="Mở trợ lý Góp Sức" aria-haspopup="dialog" onClick={()=>{start(true);ref.current?.showModal()}}>
      <MessagesSquare size={24}/><span>Hỏi Góp Sức</span>
    </button>
    <dialog ref={ref} className="dock" aria-label="Trợ lý Góp Sức" onClick={e=>{
      if(e.target===ref.current||(e.target as Element).closest("a"))ref.current?.close();
    }}>
      <div className="dock-title"><MessagesSquare/> Trợ lý Góp Sức<button aria-label="Thu nhỏ trò chuyện" onClick={()=>ref.current?.close()}><X/></button></div>
      {started&&<Chat available={available} compact/>}
    </dialog>
  </>;
}
