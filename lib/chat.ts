import { demoCashAmountIssue,emptyAssistFilters,goodsTopics,parseAssist, type AssistFilters } from "./assist.ts";
import { MAX_DEMO_CASH,MIN_DEMO_CASH,money } from "./domain.ts";
import { normalize,unitGroup } from "./match.ts";

export const chatGuides={
  cash:{text:`Mã QR trên Góp Sức là mô phỏng, không chuyển tiền qua ngân hàng. Mỗi phiếu từ ${money(MIN_DEMO_CASH)} đến ${money(MAX_DEMO_CASH)}. Bạn có thể chọn chiến dịch và góp ẩn danh.`,label:"Xem các chiến dịch",href:"/#chien-dich"},
  goods:{text:"Chọn một nhu cầu còn nhận, xem địa chỉ và giờ tiếp nhận, rồi đăng ký số lượng. Giữ mã tra cứu: nếu điểm nhận thay đổi sau khi đặt, phiếu sẽ báo lại.",label:"Xem nơi đang cần hiện vật",href:"/?cach=hien-vat#chien-dich"},
  volunteer:{text:"Chọn một ca còn chỗ rồi xác nhận giữ chỗ. Khi đến, đưa mã phiếu cho người điều phối điểm danh. Muốn hủy trước giờ bắt đầu, hãy mở liên kết thao tác riêng.",label:"Mở lịch tình nguyện",href:"/lich-tinh-nguyen"},
  lookup:{text:"Mở Tra cứu và nhập mã phiếu trên website. Mã cho phép xem trạng thái; các thao tác riêng cần liên kết riêng của phiếu. Đừng dán mã vào chatbot.",label:"Mở tra cứu phiếu",href:"/tra-cuu"},
  account:{text:"Bạn không cần tài khoản để góp sức. Nếu muốn lưu hồ sơ cá nhân, hãy mở mục Tài khoản để đăng ký, chỉnh sửa thông tin hoặc đổi mật khẩu.",label:"Mở tài khoản cá nhân",href:"/tai-khoan"},
  results:{text:"Trang kết quả từng chiến dịch tách rõ số đang hẹn, số đã nhận và số đã bàn giao. Bạn cũng có thể mở sổ thu chi và các cập nhật minh chứng.",label:"Chọn chiến dịch để xem kết quả",href:"/#chien-dich"},
} as const;
export const chatGuideIds=["cash","goods","volunteer","lookup","account","results"] as const;
export type ChatGuideId=typeof chatGuideIds[number];
export type ChatIntent="match"|"clarify"|"outside"|ChatGuideId;
export const chatIntents=["match","clarify","outside",...chatGuideIds] as const;
export const chatTurnLimit=5;
export const chatTextLimit=2000;
export type ChatCard={title:string;detail:string;href:string;label:string};
export type ChatReply={text:string;cards:ChatCard[];source:"ai"|"local";notice?:string};
export type ChatPlan={intent:ChatIntent;filters:AssistFilters;needsTime:boolean;notes:string[]};

const areaOnly=/^(?:minh\s+)?(?:o|tai|gan|khu vuc)\s+/;
const timeOnly=/\b(sang|chieu|toi|ngay|thu [2-7]|chu nhat|cuoi tuan|\d{1,2}\/\d{1,2})\b/;
const shortTime=/^(?:sang|chieu|toi|ngay|thu|chu nhat|cuoi tuan|hom nay|\d{1,2}\/)/;
const quantityOnly=/^(?:(?:minh |toi )?(?:chi |gop |con )*)?(\d{1,6})\s*(bo|kg|ky|quyen|cuon|chiec|cai)(?: thoi| nhe)?[.!?]*$/;

export function immediateChatGuide(query:string):ChatGuideId|null {
  const value=normalize(query);
  if(/\b(tra cuu|ma phieu|phieu cua toi|phieu cua minh)\b/.test(value)) return "lookup";
  if(/\b(dang ky tai khoan|dang nhap|doi mat khau|quen mat khau|ho so ca nhan|can tai khoan)\b/.test(value)) return "account";
  if(/\b(thu chi|sao ke|minh bach|ket qua chien dich|da ban giao bao nhieu)\b/.test(value)) return "results";
  if(/\b(qr|chuyen tien that|chuyen khoan that|nap tien that|an danh)\b/.test(value)) return "cash";
  if(/\b(huy ca|cach giu cho|diem danh|cach dang ky tinh nguyen)\b/.test(value)) return "volunteer";
  if(/\b(cach gop hien vat|cach dat hen|doi diem nhan)\b/.test(value)) return "goods";
  return null;
}

export function localChatPlan(turns:readonly string[],locations:string[],now:number):ChatPlan {
  let plan:ChatPlan={intent:"clarify",filters:emptyAssistFilters,needsTime:false,notes:[]};
  for(const query of turns) {
    const guide=immediateChatGuide(query);
    if(guide) {plan={intent:guide,filters:emptyAssistFilters,needsTime:false,notes:[]};continue;}
    const current=parseAssist(query,locations,now);
    const plain=normalize(query).trim();
    const prior=plan.intent==="match"?plan.filters:null;
    const isBroadGoods=/\b(hien vat gi|dang can gi|dang can hien vat|can nhan gi|co cho nao nhan hien vat)\b/.test(plain);
    if(isBroadGoods&&!current.filters.items.length) {
      current.filters={...current.filters,modes:[...new Set([...current.filters.modes,"goods" as const])],items:goodsTopics.map(topic=>({topic,quantity:null,unit:""}))};
    }
    const isBroadVolunteer=/\b(ca tinh nguyen nao|nhung ca tinh nguyen|co ca nao|ca dang mo|ca con cho)\b/.test(plain);
    if(isBroadVolunteer) {
      current.filters={...current.filters,modes:[...new Set([...current.filters.modes,"volunteer" as const])]};
      current.needsTime=false;
    }
    if(prior&&areaOnly.test(plain)&&current.filters.location&&!current.filters.modes.length) {
      plan={...plan,filters:{...prior,location:current.filters.location}};continue;
    }
    const quantity=quantityOnly.exec(plain);
    if(prior&&quantity&&prior.items.length===1&&prior.items[0].unit&&unitGroup(prior.items[0].unit)===unitGroup(quantity[2])&&Number(quantity[1])>=1&&Number(quantity[1])<=100_000) {
      plan={...plan,filters:{...prior,items:[{...prior.items[0],quantity:Number(quantity[1])}]},notes:[]};continue;
    }
    if(prior&&prior.modes.includes("volunteer")&&(shortTime.test(plain)||(plain.startsWith("con ")&&timeOnly.test(plain)))) {
      const scoped=parseAssist(`Muốn tình nguyện, ${query}`,locations,now);
      if(scoped.filters.day!=="any"||scoped.filters.date||scoped.filters.part!=="any"||scoped.needsTime) {
        plan={intent:"match",filters:{...prior,day:scoped.filters.day,date:scoped.filters.date,part:scoped.filters.part,location:scoped.filters.location||prior.location},needsTime:scoped.needsTime,notes:scoped.notes};continue;
      }
    }
    if(current.filters.modes.length) {
      plan={intent:"match",...current};continue;
    }
    plan={intent:"clarify",...current};
  }
  return plan;
}

export function chatUsesLocalOnly(last:string) {return Boolean(["cash","lookup","account"].includes(immediateChatGuide(last)??"")||demoCashAmountIssue(last));}

type PublicChoice={title:string;location:string;category:string;slug:string;received:number;status:string};
const words=(s:string)=>" "+normalize(s).replace(/[^a-z0-9]+/g," ").trim()+" ";

// Resolve text against public campaign records only. The model never supplies URLs.
export function campaignChoices(rows:readonly PublicChoice[],question:string,answer=""):ChatCard[]{
  const active=rows.filter(c=>c.status==="active");
  const query=words(question),reply=words(answer);
  const matches=active.filter(c=>words(c.title).trim().length>=5&&reply.includes(words(c.title)))
    .sort((a,b)=>reply.indexOf(words(a.title))-reply.indexOf(words(b.title)));
  const named=active.filter(c=>query.includes(words(c.title)));
  const areas=active.filter(c=>query.includes(words(c.location)));
  const themes=active.filter(c=>query.includes(words(c.category)));
  const filtered=active.filter(c=>(!areas.length||areas.includes(c))&&(!themes.length||themes.includes(c)));
  const choices=matches.length?matches:named.length?named:filtered;
  return choices.slice(0,3).map(c=>({title:c.title,detail:c.location+" · Đã nhận "+money(c.received),
    href:"/chien-dich/"+encodeURIComponent(c.slug),label:"Xem chiến dịch"}));
}
