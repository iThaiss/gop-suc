"use client";
import Image from "next/image";
import Link from "next/link";
import {ArrowUpRight,ChevronLeft,ChevronRight,MapPin,Pause,Play} from "lucide-react";
import {useEffect,useState,useRef} from "react";
import {money} from "../lib/domain";

type Slide={category:string;slug:string;title:string;location:string;photo:string;received:number;goal:number};

export function Spotlight({slides}:{slides:Slide[]}){
  const [index,set]=useState(0);
  const [stop,pause]=useState(false);
  const [hover,hold]=useState(false);
  const touch=useRef<{x:number;y:number}|null>(null);
  const swiped=useRef(false);
  const count=slides.length;
  useEffect(()=>{
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    function sync(){if(motion.matches)pause(true)}
    sync();motion.addEventListener("change",sync);
    return ()=>motion.removeEventListener("change",sync);
  },[]);
  useEffect(()=>{
    if(stop||hover||count<2)return;
    const timer=setInterval(()=>{if(!document.hidden)set(i=>(i+1)%count)},7000);
    return ()=>clearInterval(timer);
  },[stop,hover,count]);
  if(!count)return null;
  const current=index%count,s=slides[current];
  function step(d:number){pause(true);set((current+d+count)%count)}
  return <section className="showcase" aria-label="Chiến dịch nổi bật" aria-roledescription="trình chiếu"
    onMouseEnter={()=>hold(true)} onMouseLeave={()=>hold(false)}
    onFocus={e=>{if(e.target.matches(":focus-visible"))pause(true)}}
    onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();step(e.key==="ArrowLeft"?-1:1)}}}
    onTouchStart={e=>{swiped.current=false;touch.current=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null}}
    onTouchEnd={e=>{
      if(!touch.current)return;
      const dx=e.changedTouches[0].clientX-touch.current.x,dy=e.changedTouches[0].clientY-touch.current.y;
      touch.current=null;
      if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.4){swiped.current=true;step(dx<0?1:-1)}
    }}>
    <div className="cover-stage">{slides.map((item,i)=><Image key={item.slug} src={item.photo} alt="" className={i===current?"scene active":"scene"} fill sizes="(max-width:760px) 100vw, 58vw" preload={i===0}/>)}</div>
    <Link className="feature" href={"/chien-dich/"+s.slug} onClick={e=>{if(swiped.current&&e.detail){e.preventDefault();swiped.current=false}}} onPointerDown={()=>{swiped.current=false}}>
      <div key={s.slug} className="story" aria-live={stop?"polite":"off"}>
        <span className="place"><span>{s.category}</span><MapPin size={16}/>{s.location}</span>
        <strong>{s.title}</strong>
        <span className="collected">{s.received?money(s.received):"Mục tiêu"} <span>{s.received?"/ ":""}{money(s.goal)}</span></span>
        <progress aria-label="Tiến độ" value={Math.min(s.goal,s.received)} max={s.goal}/>
        <span className="go">Xem chiến dịch <ArrowUpRight size={20}/></span>
      </div>
    </Link>
    {count>1&&<div className="reel">
      <div className="marks">{slides.map((item,i)=><button type="button" key={item.slug} aria-label={"Hiện "+item.title} aria-current={current===i?"true":undefined} onClick={()=>step(i-current)}><i/><Image width={64} height={44} alt="" src={item.photo}/></button>)}</div>
      <button type="button" aria-label={stop?"Tự chuyển ảnh":"Dừng chuyển ảnh"} onClick={()=>pause(!stop)}>{stop?<Play size={16}/>:<Pause size={16}/>}</button>
      <button type="button" aria-label="Chiến dịch trước" onClick={()=>step(-1)}><ChevronLeft/></button>
      <button type="button" aria-label="Chiến dịch sau" onClick={()=>step(1)}><ChevronRight/></button>
    </div>}
  </section>
}
