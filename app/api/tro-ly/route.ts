import { NextRequest,NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin,boundedJson } from "../../../lib/api-guards.server";
import { resolveAssist } from "../../../lib/assist";
import { campaignChoices,chatGuides,chatGuideIds,chatTextLimit,chatTurnLimit,chatUsesLocalOnly,localChatPlan,type ChatGuideId,type ChatReply } from "../../../lib/chat";
import { campaigns,needs,publicOpenShifts } from "../../../lib/db";
import { money,vietnamTime } from "../../../lib/domain";
import { openRouterConfig,openRouterDialogue,potentiallyPrivate } from "../../../lib/openrouter-assist.server";
import { requester,takeRequestSlot } from "../../../lib/request-limits.server";

const schema=z.strictObject({turns:z.array(z.string().trim().min(1).max(chatTextLimit)).min(1).max(chatTurnLimit),useAi:z.boolean(),previous:z.array(z.string().max(2400)).max(3).optional()});
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"no-store"}});

export async function POST(request:NextRequest) {
  if(!assertSameOrigin(request)) return json({error:"Nguồn yêu cầu không hợp lệ."},403);
  const checked=schema.safeParse(await boundedJson(request,56000));
  if(!checked.success)return json({error:"Hãy nhập một câu ngắn và thử lại."},400);
  const {turns,useAi}=checked.data;
  const last=turns.at(-1)!;
  const now=Date.now();
  try {
    if(!await takeRequestSlot("chat",requester(request.headers),30,60_000,now)) return json({error:"Bạn gửi hơi nhanh. Thử lại sau một phút nhé."},429);
    const active=(await campaigns()).filter(item=>item.status==="active");
    let plan=localChatPlan(turns,active.map(item=>item.location),now);
    let answer="";
    const previous=checked.data.previous??[];
    let source:ChatReply["source"]="local",notice:string|undefined;
    if(useAi&&!chatUsesLocalOnly(last)) {
      const config=openRouterConfig();
      if(turns.some(potentiallyPrivate)||previous.some(potentiallyPrivate)) notice="Có thể có thông tin riêng tư. Tôi không gửi cuộc trò chuyện này ra ngoài.";
      else if(!config) notice="AI chưa bật. Đang dùng trợ lý cục bộ.";
      else {
        try {
          const [goods,shifts]=await Promise.all([needs(),publicOpenShifts(new Date(now).toISOString())]);
          const catalog=active.filter(c=>!potentiallyPrivate(c.title+" "+c.location)).slice(0,10).map(c=>({
            title:c.title,area:c.location,goal:c.goal,received:c.received,spent:c.spent,
            needs:goods.filter(g=>g.slug===c.slug&&!potentiallyPrivate(g.name+" "+g.unit)).slice(0,5)
              .map(g=>({name:g.name,remaining:Math.max(0,g.target-g.received-g.pledged),unit:g.unit})),
            shifts:shifts.filter(t=>t.slug===c.slug&&!potentiallyPrivate(t.title)).slice(0,3)
              .map(t=>({name:t.title,start:vietnamTime(t.startsAt),remaining:t.capacity-t.reserved}))
          }));
          const result=await openRouterDialogue(turns,config,now,request.signal,fetch,catalog,previous);
          if(result){
            // Prefill only offers independently parsed from the user's own words.
            for(const item of result.filters.items){
              const offer=plan.filters.items.find(i=>i.topic===item.topic&&i.unit===item.unit);
              if(!offer||offer.quantity!==item.quantity)item.quantity=null;
            }
            if(plan.filters.money!==result.filters.money)result.filters.money=null;
            plan=result;answer=result.answer;source="ai";
          }
        } catch { /* Keep the on-site answer when the provider is unavailable. */ }
        notice??=source==="local"?"AI chưa phản hồi. Đang dùng trợ lý cục bộ.":undefined;
      }
    }
    const cards:ChatReply["cards"]=[];
    let text:string;
    if((chatGuideIds as readonly string[]).includes(plan.intent)) {
      const {text:guidance,...link}=chatGuides[plan.intent as ChatGuideId];
      text=guidance;cards.push({title:link.label,detail:"",...link});
    } else if(plan.intent!=="match"||!plan.filters.modes.length) {
      text=plan.intent==="outside"?"Tôi hỗ trợ các việc trên Góp Sức: tìm cách góp, lịch tình nguyện, tra cứu phiếu và hồ sơ. Bạn muốn làm việc nào?"
        :"Bạn muốn góp tiền mô phỏng, gửi hiện vật hay tham gia một ca? Cho tôi biết bạn có gì hoặc bạn rảnh lúc nào nhé.";
    } else {
      const {filters,needsTime}=plan;
      const [items,slots]=await Promise.all([filters.modes.includes("goods")?needs():[],filters.modes.includes("volunteer")&&!needsTime?publicOpenShifts(new Date(now).toISOString()):[]]);
      const matched=resolveAssist(filters,active,items,slots,now,needsTime);
      for(const row of matched.goods.slice(0,2)) {
        const quantity=row.suggested??row.available;
        cards.push({title:row.name,detail:`${row.campaign.title} · ${row.campaign.location} · ${row.suggested===null?"Còn nhận":"Có thể góp"} ${quantity} ${row.unit}`,
          href:`/chien-dich/${row.campaign.slug}?mon=${row.id}${row.suggested?`&soLuong=${row.suggested}`:""}#gop`,label:"Xem cách góp"});
      }
      for(const row of matched.volunteer.slice(0,2)) cards.push({title:row.title,detail:`${vietnamTime(row.startsAt)} · ${row.campaign.location} · Còn ${row.available} chỗ`,href:`/chien-dich/${row.campaign.slug}?ca=${row.id}#tinh-nguyen`,label:"Xem ca"});
      for(const row of matched.cash.slice(0,2)) cards.push({title:row.campaign.title,detail:`${row.campaign.location} · ${row.amount?`${money(row.amount)} mô phỏng`:"Chọn số tiền mô phỏng"}`,href:`/chien-dich/${row.campaign.slug}?gop=tien${row.amount?`&soTien=${row.amount}`:""}#gop`,label:"Xem cách góp"});
      const follow=needsTime?"Bạn rảnh ngày hoặc buổi nào? Tôi chưa chọn ca khi lịch còn chưa rõ."
        :cards.length?`Tôi tìm thấy lựa chọn đang mở${filters.location?` ở ${filters.location}`:""}. Bạn có thể hỏi tiếp để đổi khu vực, số lượng hoặc thời gian.`
        :"Hiện không có lựa chọn khớp các điều kiện này. Bạn muốn đổi khu vực, ngày hoặc loại hiện vật không?";
      text=[...plan.notes,follow].join("\n\n");
    }
    if(answer){
      text=answer;
      if(!cards.length&&/tạo chiến dịch|mở chiến dịch|tạo quỹ|lập chiến dịch/i.test(last))
        cards.push({title:"Tạo chiến dịch",detail:"",href:"/tao-chien-dich",label:"Tạo chiến dịch"});
      if(!cards.length){
        const choices=campaignChoices(active,last,answer);
        if(/so sánh|chiến dịch|dự án/i.test(last)||choices.some(c=>answer.toLowerCase().includes(c.title.toLowerCase())))
          cards.push(...choices);
      }
    }
    else if(/^(xin chào|chào|hello|hi|alo)[!.?\s]*$/i.test(last))
      text="Chào bạn! Mình có thể giúp bạn chọn chiến dịch, tìm nơi nhận đồ hoặc xem ca tình nguyện. Bạn muốn bắt đầu từ đâu?";
    else if(/tạo chiến dịch|mở chiến dịch|tạo quỹ|lập chiến dịch/i.test(last)){
      text="Bạn đăng nhập, gửi hồ sơ tổ chức rồi viết đề xuất. Quản trị viên sẽ xác minh hồ sơ trước khi công bố chiến dịch.";
      cards.splice(0,cards.length,{title:"Tạo chiến dịch",detail:"",href:"/tao-chien-dich",label:"Tạo chiến dịch"});
    }else if(/chiến dịch|dự án/i.test(last)&&!cards.length&&active.length){
      cards.push(...campaignChoices(active,last));
      text=cards.length?"Bạn có thể xem các chiến dịch đang mở dưới đây.":"Chưa có chiến dịch phù hợp. Bạn muốn thử khu vực khác không?";
    }
    return json({text,cards,source,notice} satisfies ChatReply);
  } catch {
    console.error("Chat assistant request failed");
    return json({error:"Chưa kết nối được trợ lý. Bạn vẫn có thể dùng bộ lọc nhanh."},500);
  }
}
