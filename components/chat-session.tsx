"use client";

import {createContext,useContext,useRef,useState,type ReactNode} from "react";
import type {ChatReply} from "../lib/chat";

type Turn={id:number;question:string;ai:boolean;reply?:ChatReply;error?:string};

function useConversation(){
  const [history,setHistory]=useState<Turn[]>([]);
  const [draft,setDraft]=useState("");
  const [enabled,setEnabled]=useState(false);
  const [busy,setBusy]=useState(false);
  const nextId=useRef(0);
  const active=useRef(false);
  return {history,setHistory,draft,setDraft,enabled,setEnabled,busy,setBusy,nextId,active};
}

const Session=createContext<ReturnType<typeof useConversation>|null>(null);

// Survives client-side navigation, never written to storage or a public URL.
export function ChatSession({children}:{children:ReactNode}){
  const conversation=useConversation();
  return <Session.Provider value={conversation}>{children}</Session.Provider>;
}
export function useChatSession(){
  const session=useContext(Session);
  if(!session)throw new Error("ChatSession missing");
  return session;
}
