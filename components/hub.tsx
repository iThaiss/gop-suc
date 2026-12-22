"use client";
import {PinPicker} from "./pin-picker";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useState,type FormEvent,type ReactNode} from "react";
import {Bell,BellRing,Sparkles} from "lucide-react";
import {categories,covers,coverLabels,vietnamTime} from "../lib/domain";
import type {Comment,Proposal} from "../lib/community.server";

type Result={text?:string;checks?:string[];notice?:string;error?:string};
async function post(input:object):Promise<Result>{
  const r=await fetch("/api/cong-dong",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input),signal:AbortSignal.timeout(18000)});
  const data=await r.json();
  if(!r.ok)throw Error(data.error??"Vui lòng thử lại.");
  return data;
}
function useAction(){
  const router=useRouter();
  const [busy,set]=useState(false),[error,warn]=useState("");
  async function run(data:object,finish?:(r:Result)=>void){
    if(busy)return;
    set(true);warn("");
    try{
      const result=await post(data);
      if(finish)finish(result);else router.refresh();
    }catch(e){warn(e instanceof Error?e.message:"Thử lại sau.")}
    finally{set(false)}
  }
  return {busy,run,error:error&&<p role="alert" className="error">{error}</p>};
}
export function HubForm({data,label,children}:{data:Record<string,string|boolean>;label:string;children?:ReactNode}){
  const {busy,run,error}=useAction(),router=useRouter();
  const [done,finish]=useState(false);
  return <form className="form hub-form" onChange={()=>finish(false)} onSubmit={e=>{
    e.preventDefault();const form=e.currentTarget;
    void run({...Object.fromEntries(new FormData(form)),...data},()=>{if(data.action!=="setPin")form.reset();finish(true);router.refresh()});
  }}>
    {children}<button className="button" disabled={busy}>{busy?"Đang gửi…":label}</button>{error}{done&&<small role="status">Đã lưu</small>}
  </form>
}
export function Review({kind,code}:{kind:"creator"|"proposal";code:string}){
  const {busy,run,error}=useAction(),[note,edit]=useState("");
  const decide=(approve:boolean)=>run({action:"review",kind,key:code,approve,note});
  return <div className="stack"><input aria-label="Ghi chú duyệt" value={note} onChange={e=>edit(e.target.value)} maxLength={200} placeholder="Lý do nếu từ chối"/>
    <div className="row"><button className="button" disabled={busy} onClick={()=>void decide(true)}>{kind==="creator"?"Xác minh":"Duyệt và công bố"}</button>
    <button className="button outline" disabled={busy||!note.trim()} onClick={()=>void decide(false)}>Từ chối</button></div>{error}</div>
}
export function Follow({slug,initial,logged}:{slug:string;initial:boolean;logged:boolean}){
  const {busy,run,error}=useAction(),[on,toggle]=useState(initial);
  if(!logged)return <Link className="follow" href={"/tai-khoan?theo="+slug}><Bell size={16}/> Theo dõi</Link>;
  return <><button className="follow" aria-pressed={on} disabled={busy} onClick={()=>void run({action:"follow",slug,enable:!on},()=>toggle(!on))}>{on?<BellRing size={16}/>:<Bell size={16}/>}{on?"Đang theo dõi":"Theo dõi"}</button>{error}</>
}
export function Discussion({items,logged,slug,admin}:{items:Comment[];logged:boolean;slug:string;admin:boolean}){
  const [limit,more]=useState(5);
  const main=items.filter(c=>!c.parent);
  const form=(parent?:string)=><HubForm data={{action:"comment",slug,...(parent?{parent}:{})}} label={parent?"Gửi trả lời":"Đăng bình luận"}>
    <textarea name="body" required maxLength={500} aria-label="Bình luận" placeholder="Nội dung và tên hiển thị sẽ công khai" rows={2}/>
    </HubForm>;
  const comment=(c:Comment)=><article key={c.id} className="question">
    <strong>{c.author}{!!c.host&&" · Người tổ chức"}</strong> <small>{vietnamTime(new Date(Number(c.created)).toISOString())}</small>
    <p>{c.body}</p>
    {admin&&<HubForm data={{action:"hide",id:c.id}} label="Ẩn nội dung"/>}
  </article>;
  return <section className="panel stack" id="hoi-dap"><h2>Hỏi đáp</h2>
    {logged?form():<Link href={"/tai-khoan?hoi="+slug}>Đăng nhập để bình luận</Link>}
    {main.slice(0,limit).map(c=><div key={c.id}>{comment(c)}
      <div className="replies">{items.filter(r=>r.parent===c.id).reverse().map(comment)}</div>
      {logged&&<details><summary>Trả lời</summary>{form(c.id)}</details>}</div>)}
    {main.length>limit&&<button className="button outline" onClick={()=>more(limit+5)}>Xem thêm</button>}
  </section>
}
export function Audit({slug}:{slug:string}){
  const {busy,run,error}=useAction(),[result,set]=useState<Result>();
  return <section className="stack"><button className="button outline" disabled={busy} onClick={()=>void run({action:"audit",slug},set)}><Sparkles size={17}/>{busy?"Đang rà soát…":"AI rà soát thu chi"}</button>
    <small>Chỉ gửi số liệu thu chi cho OpenRouter. Gợi ý không phải kết luận kiểm toán.</small>
    {error}{result&&<div role="status"><p>{result.text||result.notice}</p><ul>{result.checks?.map(c=><li key={c}>{c}</li>)}</ul></div>}
  </section>
}
export function ProposalForm({revision}:{revision?:Proposal}){
  const router=useRouter();
  const {busy,run,error}=useAction();
  const [description,edit]=useState(revision?.description??""),[result,set]=useState<Result>();
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget;
    const data=Object.fromEntries(new FormData(form));
    const goal=Number(data.goal);
    if((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="draft"){
      if(description.trim().length<8)return set({notice:"Nhập vài ý chính để AI viết nháp."});
      void run({...data,goal,action:"draft",notes:description},set);
    }else{
      if(description.trim().length<30)return set({notice:"Mô tả cần ít nhất 30 ký tự."});
      void run({...data,goal,action:"propose",revision:revision?.slug,description},()=>{edit("");form.reset();set({notice:"Đã gửi duyệt. Theo dõi trạng thái ở bên dưới."});router.refresh()});
    }
  }
  return <form className="form" onSubmit={submit}>
    <label>Tên chiến dịch<input name="title" defaultValue={revision?.title} minLength={5} maxLength={100} required/></label>
    <div className="duo"><label>Khu vực<input name="location" defaultValue={revision?.location} required minLength={2} maxLength={60}/></label>
    <label>Mục tiêu (₫)<input type="number" name="goal" defaultValue={revision?.goal} required min={1000} max={1000000000}/></label>
    <label>Chủ đề<select name="category" defaultValue={revision?.category}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Ảnh bìa<select name="cover" defaultValue={revision?.cover}>{covers.map(c=><option value={c} key={c}>{coverLabels[c]}</option>)}</select></label></div>
    <PinPicker initial={revision?.pin} area={revision?.location}/>
    <label>Mô tả<textarea rows={5} required maxLength={900} placeholder="Ai cần giúp? Cần gì và dùng tiền ra sao?" value={description} onChange={e=>{edit(e.target.value);set(undefined)}}/></label>
    <small>Chỉ dùng thông tin công khai. Khi chọn AI, nội dung sẽ được gửi tới OpenRouter.</small>
    <div className="row"><button className="button" disabled={busy}>{revision?"Gửi lại để duyệt":"Gửi duyệt"}</button>
      <button className="button outline" value="draft" disabled={busy}><Sparkles size={16}/>Viết nháp với AI</button></div>
    {busy&&<p role="status">Đang xử lý…</p>}{error}{result&&<div role="status" className="stack"><p>{result.text||result.notice}</p>{result.text&&<button type="button" className="button outline" onClick={()=>{edit(result.text!);set(undefined)}}>Dùng bản nháp</button>}</div>}
  </form>
}
