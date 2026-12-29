"use client";
import {useState,useRef,useEffect,type FormEvent} from "react";
import Script from "next/script";
type Google={initialize:(args:{client_id:string;nonce:string;callback:(s:{credential:string})=>void})=>void;renderButton:(el:HTMLElement,opts:object)=>void};
export function GoogleButton({client}:{client:string}){
  const host=useRef<HTMLDivElement>(null);
  const [ready,set]=useState(false),[error,fail]=useState(false),[shown,setShown]=useState(false);
  useEffect(()=>{
    if(!ready)return;
    let disposed=false;
    async function send(body:object){
      const res=await fetch("/api/google",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!res.ok)throw Error();
      return res.json();
    }
    void send({start:true}).then(({nonce})=>{
      if(!host.current||disposed)return;
      const api=(window as Window&{google?:{accounts:{id:Google}}}).google?.accounts.id;
      if(!api)return fail(true);
      api.initialize({client_id:client,nonce,callback:({credential})=>{void send({credential}).then(()=>window.location.reload()).catch(()=>fail(true))}});
      api.renderButton(host.current,{theme:"outline",size:"large",locale:"vi",text:"continue_with",width:250});
      if(host.current.childElementCount>0) setShown(true);
    }).catch(()=>fail(true));
    return ()=>{disposed=true};
  },[ready,client]);
  return <><Script src="https://accounts.google.com/gsi/client" onReady={()=>set(true)} onError={()=>fail(true)}/><div ref={host} className={shown?"google-slot":"google-slot google-slot-pending"}/>{shown&&<div className="auth-divider"><span>hoặc dùng tài khoản</span></div>}{error&&<p role="alert">Không kết nối Google. Tải lại trang hoặc dùng mật khẩu.</p>}</>
}
export function PrintButton(){return <button className="button" onClick={()=>window.print()}>In / Lưu PDF</button>}

export function Recovery({create=false}:{create?:boolean}){
  const [message,set]=useState(""),[code,show]=useState(""),[busy,wait]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget;
    set("");show("");wait(true);
    try{
      const res=await fetch("/api/tai-khoan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...Object.fromEntries(new FormData(form)),action:create?"makeRecovery":"recover"})});
      const result=await res.json();
      if(!res.ok){set(result.error);return}
      form.reset();
      if(create)show(result.recovery);else set("Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới.");
    }catch{set("Không kết nối được.")}
    finally{wait(false)}
  }
  return <details onToggle={e=>{if(!e.currentTarget.open)show("")}}><summary>{create?"Mã khôi phục":"Quên mật khẩu?"}</summary>
    <form className="form" onSubmit={submit}>
      <small>{create?"Lưu mã ở nơi an toàn. Tạo lại sẽ vô hiệu mã cũ.":"Dùng mã đã tạo trong Của tôi. Nếu đăng ký bằng Google, hãy đăng nhập bằng Google."}</small>
      {!create&&<><label>Tên đăng nhập<input required name="username" autoComplete="username"/></label>
        <label>Mã khôi phục<input required name="recovery" autoComplete="off" pattern="[a-f0-9]{40}" maxLength={40}/></label></>}
      <label>{create?"Mật khẩu hiện tại":"Mật khẩu mới (từ 12 ký tự)"}<input name="password" type="password" required minLength={12} maxLength={128} autoComplete={create?"current-password":"new-password"}/></label>
      <button className="button" disabled={busy}>{create?"Tạo mã dùng một lần":"Đặt lại mật khẩu"}</button>
      {code&&<code className="recovery">{code}</code>}<small role="status">{message}</small>
    </form>
  </details>
}
