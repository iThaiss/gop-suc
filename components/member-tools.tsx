"use client";
import {createContext,useContext,useState} from "react";
import {Bookmark,BookmarkCheck,CalendarDays,Compass,Sparkles,Ticket,UserRound} from "lucide-react";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";

const Member=createContext<{name:string;saved:string[]}|null>(null);
export function MemberTools({name,saved,children}:{name?:string;saved:string[];children:React.ReactNode}){
  return <Member.Provider value={name?{name,saved}:null}>{children}</Member.Provider>
}
export function Menu({unread}:{unread:boolean}){
  const user=useContext(Member),path=usePathname();
  const links=[
    ["/","Khám phá",Compass,false],["/lich-tinh-nguyen","Tình nguyện",CalendarDays,false],
    ["/tro-ly","Trợ lý AI",Sparkles,true],["/tra-cuu","Tra phiếu",Ticket,false],
    ["/tai-khoan",user?"Của tôi":path==="/quan-tri"?"Cá nhân":"Đăng nhập",UserRound,false]
  ] as const;
  return <nav className="menu" aria-label="Điều hướng chính">{links.map(([url,label,Icon,desktopOnly])=>
    <Link key={url} href={url} className={desktopOnly?"nav-desktop-only":undefined} aria-current={path===url?"page":undefined}><Icon size={19}/>{label}{unread&&url==="/tai-khoan"&&<i className="unread" aria-label="Thông báo mới"/>}</Link>
  )}</nav>
}
export function Save({slug,title}:{slug:string;title:string}){
  const user=useContext(Member),router=useRouter();
  const saved=user?.saved.includes(slug);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const label=!user?"Đăng nhập để lưu "+title:(saved?"Bỏ lưu ":"Lưu ")+title;
  async function toggle(){
    if(!user)return router.push("/tai-khoan?luu="+encodeURIComponent(slug));
    setBusy(true);setError("");
    try{
      const res=await fetch("/api/tai-khoan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"bookmark",slug,save:!saved})});
      if(!res.ok)throw Error((await res.json()).error);
      router.refresh();
    }catch(e){setError(e instanceof Error?e.message:"Chưa lưu được")}
    finally{setBusy(false)}
  }
  return <span className="save-wrap"><button type="button" className="save" aria-label={label} title={label} disabled={busy} aria-pressed={!!saved} onClick={toggle}>{saved?<BookmarkCheck size={20}/>:<Bookmark size={20}/>}</button>{error&&<small role="alert">{error}</small>}</span>
}
export function SaveTicket({onChange}:{onChange?:(v:boolean)=>void}){
  const user=useContext(Member);
  return user?<label className="check ticket-opt"><input type="checkbox" name="savePrivate" onChange={e=>onChange?.(e.target.checked)}/>Lưu phiếu riêng vào “Của tôi”{onChange?" để nhận chứng nhận sau khi điểm danh":""}</label>:null
}
