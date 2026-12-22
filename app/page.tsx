import Image from "next/image";
import Link from "next/link";
import {Spotlight} from "../components/spotlight";
import {Save} from "../components/member-tools";
import { MapPin, ArrowUpRight } from "lucide-react";
import { CampaignMap } from "../components/campaign-map";
import { DiscoveryToolbar } from "../components/discovery-toolbar";
import { campaigns, needs, publicOpenShifts } from "../lib/db";
import { categories, money, picture } from "../lib/domain";
import { mapRegionId, regionForLocation } from "../lib/campaign-map";
import { acceptsDiscoveryMode, discoveryHref, discoveryMode, discoveryOffers, emptyOffers } from "../lib/discovery";

export const dynamic = "force-dynamic";

function searchable(value: string) {
  return value.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

export default async function Home({searchParams}: {searchParams:Promise<{nhom?:string;q?:string;kieu?:string;vung?:string;cach?:string;xep?:string}>}) {
  const params = await searchParams;
  const category = categories.find(name => name === params.nhom) ?? "";
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 90) : "";
  const mapMode=params.kieu==="ban-do";
  const region=mapRegionId(params.vung);
  const sort=params.xep==="moi"||params.xep==="gan-du"?params.xep:"";
  const mode=discoveryMode(params.cach);
  const now=new Date();
  const [rows,allNeeds,openShifts] = await Promise.all([campaigns(),needs(),publicOpenShifts(now.toISOString())]);


  const offers=discoveryOffers(rows,allNeeds,openShifts,now.getTime());
  const keywords=new Map<string,string[]>();
  for(const item of [...allNeeds,...openShifts]){
    const terms=keywords.get(item.slug)??[];
    terms.push("name" in item?item.name:item.title);
    keywords.set(item.slug,terms);
  }
  const searched = rows.filter(c => (!category || c.category === category) &&
    (!query || searchable([c.title,c.location,c.category,...keywords.get(c.slug)??[]].join(" ")).includes(searchable(query))));
  if(sort==="moi")searched.reverse();
  if(sort==="gan-du")searched.sort((a,b)=>{
    const score=(c:typeof a)=>c.status==="closed"?-2:c.received>=c.goal?-1:c.received/c.goal;
    return score(b)-score(a);
  });
  const filtered=searched.filter(c=>(!region||regionForLocation(c.location)?.id===region)&&acceptsDiscoveryMode(offers.get(c.slug)??emptyOffers,mode));
  const showMap=mapMode&&searched.length>0;

  return <div className="shell home">
    {!sort&&!category&&!query&&!region&&!mapMode&&mode==="all"&&<Spotlight slides={rows.filter(c=>c.status==="active").slice(0,6).map(({slug,title,location,category,cover,received,goal})=>({slug,title,location,category,photo:picture(cover,slug),received,goal}))}/>}
    <section className="campaigns" id="chien-dich">
      <DiscoveryToolbar category={category} query={query} sort={sort} count={filtered.length} map={mapMode} mode={mode}/>
      {showMap ? <CampaignMap key={`${category}:${query}`} mode={mode}
        campaigns={searched.map(({slug,title,location,category,status,cover,received,pin,pin_demo})=>({pin,pin_demo,received,photo:picture(cover,slug),slug,title,location,category,status,offers:offers.get(slug)??emptyOffers}))}/> : <div className="cards">{filtered.map((c,i) => {
        const path = "/chien-dich/" + c.slug;
        const percent = Math.min(100, Math.floor(c.received / c.goal * 100));
        const ways=offers.get(c.slug)??emptyOffers;
        const need=ways.goods.find(n=>query&&searchable(n.name).includes(searchable(query)))??ways.goods[0],shift=ways.shifts.find(v=>query&&searchable(v.title).includes(searchable(query)))??ways.shifts[0];
        const closed=c.status==="closed";
        const [cta,href]=closed?["Xem kết quả",path+"/ket-qua"]
          :mode==="tien"?["Góp tiền",path+"?gop=tien#gop"]
          :mode==="hien-vat"?["Chọn hiện vật",ways.goods.length===1?path+"?mon="+need.id+"#gop":path+"#hien-vat"]
          :mode==="tinh-nguyen"?["Chọn ca",shift?path+"?ca="+shift.id+"#tinh-nguyen":path+"#tinh-nguyen"]:["Xem chiến dịch",path];
        return <article className="card" key={c.slug}>
          <Save slug={c.slug} title={c.title}/>
          <Link href={path} className="card-photo" aria-label={c.title}>
            <Image src={picture(c.cover,c.slug)} alt="" fill loading={i<3?"eager":"lazy"} sizes="(max-width: 650px) 100vw, (max-width: 950px) 50vw, 34vw"/>
            <span className="photo-category">{closed?"Đã kết thúc":c.category}</span>
          </Link>
          <div className="card-content"><div className="card-place"><MapPin size={15}/>{c.location}</div>
            <h3><Link href={path}>{c.title}</Link></h3>
            <p className="one-need">{closed?"Xem thu chi và kết quả bàn giao":mode==="tinh-nguyen"&&shift?shift.title+" · còn "+shift.remaining+" chỗ":need&&mode!=="tien"?need.name+" · Cần thêm "+need.remaining+" "+need.unit:c.received<c.goal?"Còn thiếu "+money(c.goal-c.received):"Đã đạt mục tiêu"}</p>
            <progress aria-label="Tiến độ gây quỹ" value={Math.min(c.received,c.goal)} max={c.goal}/>
            <div className="card-progress"><span><strong>{money(c.received)}</strong> / {money(c.goal)}</span><b>{percent}%</b></div>
            <Link className="card-link" href={href}>{cta}<ArrowUpRight size={18}/></Link>
          </div>
        </article>;
      })}</div>}
      {!showMap&&!filtered.length&&<div className="empty-campaigns"><h2>Không có chiến dịch phù hợp</h2><p>Thử tìm theo tên vùng hoặc món đồ, chẳng hạn “Huế” hay “gạo”.</p><Link href={discoveryHref({query:"",category:"",mode:"all",map:mapMode})}>Bỏ bộ lọc</Link></div>}
    </section>

  </div>;
}
