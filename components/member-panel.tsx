"use client";

import { useRef,useState,type FormEvent } from "react";
import {GoogleButton,Recovery} from "./security-tools";
import {Eye,EyeOff} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MemberProfile } from "../lib/member-account";

export function MemberPanel({initial,client,googleOnly}:{client?:string;googleOnly:boolean;initial:MemberProfile|null}) {
  const router=useRouter();
  const [profile,setProfile]=useState(initial);
  const [visible,reveal]=useState(false);
  const [register,setRegister]=useState(false);
  const [busy,setBusy]=useState("");
  const [status,setStatus]=useState<{action:string;text:string;failed?:boolean}>();
  const pending=useRef(false);

  async function send(action:string,event?:FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if(pending.current)return;
    const form=event?.currentTarget;
    const fields=form?Object.fromEntries(new FormData(form)):{};
    if(action==="password"&&fields.next!==fields.confirmNext) {
      setStatus({action,text:"Hai lần nhập mật khẩu mới chưa khớp.",failed:true});return;
    }
    delete fields.confirmNext;
    pending.current=true;setBusy(action);setStatus(undefined);
    try {
      const response=await fetch("/api/tai-khoan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...fields,action}),signal:AbortSignal.timeout(12_000)});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error??"Chưa lưu được thông tin.");
      // Switch the menu, private library and form together on an identity change.
      if(action==="logout"||action==="login"||action==="register"){
        window.location.replace(window.location.pathname+window.location.search);
        return;
      }
      setProfile(result.profile);
      if(action==="password") form?.reset();
      const messages:Record<string,string>={profile:"Đã lưu hồ sơ.",password:"Đã đổi mật khẩu. Các phiên đăng nhập khác đã được thoát.",login:"Đã đăng nhập.",register:"Đã tạo tài khoản.",logout:"Đã đăng xuất."};
      setStatus({action,text:messages[action]});router.refresh();
    } catch(error) {setStatus({action,text:error instanceof Error?error.message:"Chưa kết nối được.",failed:true});}
    finally {pending.current=false;setBusy("");}
  }
  function feedback(action:string) {
    return status?.action===action?<p className={status.failed?"error":"member-status"} role={status.failed?"alert":"status"}>{status.text}</p>:null;
  }
  if(!profile) {
    const action=register?"register":"login";
    return <section className="panel member-sign-in">
      <h1>Tài khoản</h1>
      <div className="row" aria-label="Chọn thao tác tài khoản">
        <button type="button" className={register?"button outline":"button"} disabled={!!busy} aria-pressed={!register} onClick={()=>{reveal(false);setRegister(false);setStatus(undefined);}}>Đăng nhập</button>
        <button type="button" className={register?"button":"button outline"} disabled={!!busy} aria-pressed={register} onClick={()=>{reveal(false);setRegister(true);setStatus(undefined);}}>Đăng ký</button>
      </div>
      {client&&<><GoogleButton client={client}/><div className="auth-divider"><span>hoặc dùng tài khoản</span></div></>}{feedback("logout")}
      <form key={action} className="form" onSubmit={event=>void send(action,event)}>
        {register&&<label>Tên hiển thị<input name="display_name" required minLength={2} maxLength={60} autoComplete="name"/></label>}
        <label>Tên đăng nhập<input name="username" required minLength={3} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_]{2,31}" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder={register?"Ví dụ: minh_anh":"Tên đăng nhập"} title="3–32 ký tự, dùng chữ không dấu, số và dấu gạch dưới"/></label>
        {register&&<small>3–32 ký tự: chữ không dấu, số hoặc dấu gạch dưới. Bắt đầu bằng chữ hoặc số.</small>}
        <div><label htmlFor="member-pass">Mật khẩu</label><span className="passbox"><input id="member-pass" name="password" type={visible?"text":"password"} required minLength={12} maxLength={128} autoComplete={register?"new-password":"current-password"}/><button type="button" aria-label={visible?"Ẩn mật khẩu":"Hiện mật khẩu"} onClick={()=>reveal(!visible)}>{visible?<EyeOff size={19}/>:<Eye size={19}/>}</button></span></div>
        {register&&<small>Tối thiểu 12 ký tự. Sau khi đăng ký, hãy tạo mã khôi phục trong Của tôi.</small>}
        <button className="button" disabled={!!busy}>{busy?"Đang xử lý…":register?"Tạo tài khoản":"Đăng nhập"}</button>
        {feedback(action)}
      </form>
      {!register&&<Recovery/>}<Link className="guest-link" href="/">Tiếp tục với tư cách khách</Link>
    </section>;
  }
  return <div className="member-grid" id="ho-so">
    <section className="panel" aria-labelledby="member-details"><h2 id="member-details">Hồ sơ của bạn</h2>
      {feedback("register")}{feedback("login")}
      <form className="form" onSubmit={event=>void send("profile",event)}>
        <label>Tên đăng nhập<input value={profile.username} readOnly/></label>
        <label>Tên hiển thị<input name="display_name" defaultValue={profile.display_name} required minLength={2} maxLength={60} autoComplete="name"/></label>
        <label>Khu vực (tùy chọn)<input name="area" defaultValue={profile.area} maxLength={60} placeholder="Ví dụ: Huế"/></label>
        <label>Giới thiệu (tùy chọn)<textarea name="about" defaultValue={profile.about} maxLength={240} rows={3}/></label>
        <button className="button" disabled={!!busy}>{busy==="profile"?"Đang lưu…":"Lưu hồ sơ"}</button>{feedback("profile")}
      </form>
    </section>
    <section className="panel"><h2>Đăng nhập và bảo mật</h2>{googleOnly&&<p>Tài khoản này dùng Google để đăng nhập.</p>}{!googleOnly&&<><Recovery create/><details><summary>Đổi mật khẩu</summary>
      <form className="form" onSubmit={event=>void send("password",event)}>
        <label>Mật khẩu hiện tại<input name="current" type="password" required minLength={12} maxLength={128} autoComplete="current-password"/></label>
        <label>Mật khẩu mới<input name="next" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
        <label>Nhập lại mật khẩu mới<input name="confirmNext" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
        <button className="button outline" disabled={!!busy}>{busy==="password"?"Đang đổi…":"Đổi mật khẩu"}</button>{feedback("password")}
      </form>
      </details></>}<button type="button" className="button member-logout" disabled={!!busy} onClick={()=>void send("logout")}>Đăng xuất</button>{feedback("logout")}
    </section>
  </div>;
}
