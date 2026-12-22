export const categories = ["Giáo dục", "Thực phẩm", "Cứu trợ"] as const;
export const covers = ["school", "meals", "relief", "books", "lunchbox", "blankets"] as const;
export const coverLabels:Record<typeof covers[number],string>={school:"Trường học",meals:"Bếp cộng đồng",relief:"Vật tư",books:"Tủ sách",lunchbox:"Suất cơm",blankets:"Chăn ấm"};
// Earlier demo records share category defaults. Preserve explicitly selected new covers.
const campaignArt = new Map([
  ["tu-sach-luan-phien:school","books"],
  ["com-am-tan-nha:meals","lunchbox"],
  ["tram-tru-mua:relief","blankets"],
]);
export const MIN_DEMO_CASH=1_000;
export const MAX_DEMO_CASH=1_000_000_000;
export const vnToday=(now=Date.now())=>new Date(now+7*3_600_000).toISOString().slice(0,10);
export function canCheckIn(startsAt:string,now=Date.now()) {
  const start=Date.parse(startsAt);
  return Number.isFinite(start)&&now>=start-3_600_000&&now<=start+12*3_600_000;
}
export type Role = "admin" | "organizer";
export type Campaign = {
  pin?:string; pin_demo?:number;
  slug: string; title: string; description: string; category: string; location: string;
  cover: string; goal: number; status: "draft" | "active" | "closed"; owner: string;
  received: number; spent: number;
};
export type PublicPoint = {point_name:string|null;point_address:string|null;point_hours:string|null;point_map:number|null;point_revision:number|null};
export type Need = Partial<PublicPoint> & {
  id: number; slug: string; name: string; unit: string; target: number; received: number;
  pledged: number; handoff: string; topic: string; delivered?:number;
};
export type GoodsDelivery={id:number;need_id:number;name:string;unit:string;quantity:number;title:string;delivery_day:string;update_id:number|null};
export type Update = { id: number; slug: string; title: string; body: string; image: string; created: string; hasPhoto: number };
export type CampaignImpact = Pick<Campaign, "slug" | "title" | "status" | "received" | "spent" | "goal"> & {
  updates: Pick<Update, "id" | "title" | "created">[];
};
export type Expense = { id: number; title: string; amount: number; evidence: string; created: string; photo_sha: string | null; photo_hidden: number };
export const expensePhotoPath = (slug:string,id:number) => `/api/gopsuc/expense-photos/${slug}/${id}`;
export type Receipt = Partial<PublicPoint> & {
  code: string; slug: string; kind: "cash" | "goods"; amount: number;
  status: "pending" | "confirmed" | "cancelled"; actual: number | null;
  needId: number | null; needName: string | null; unit: string | null; handoff: string | null; handoff_revision?:number|null;
};
export type HandoffReceipt = Pick<Receipt,"code"|"slug"|"amount"|"status"|"actual"|"needName"|"unit"|"handoff"|"handoff_revision"|keyof PublicPoint>;
export type VolunteerShift = {id:number;slug:string;title:string;location:string;startsAt:string;capacity:number;reserved:number;attended?:number};
export type VolunteerBooking = {code:string;slug:string;shiftId:number;title:string;location:string;startsAt:string;status:"booked"|"cancelled";checked_in_at?:string|null};
export const shiftCalendarPath = (slug:string,shiftId:number) => `/api/gopsuc/volunteer-calendar/${slug}/${shiftId}`;
export function publicRowId(raw:unknown) {
  return typeof raw==="string"&&/^[1-9]\d{0,9}$/.test(raw)&&Number(raw)<=2_147_483_647?Number(raw):undefined;
}
export const needSharePath=(slug:string,id:number)=>`/chien-dich/${slug}?nhuCau=${id}#mon-${id}`;
export const shiftSharePath=(slug:string,id:number)=>`/chien-dich/${slug}?xemCa=${id}#ca-${id}`;
export function vietnamTime(iso: string) {
  return new Intl.DateTimeFormat("vi-VN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Ho_Chi_Minh"}).format(new Date(iso));
}
export const money = (n: number) => new Intl.NumberFormat("vi-VN", {style:"currency",currency:"VND"}).format(n);
export function picture(cover:string,slug=""){
  const key=campaignArt.get(slug+":"+cover)??cover;
  return covers.includes(key as typeof covers[number]) ? `/photos/${key}.webp` : "/photos/school.webp";
}
export const updatePicture = (post: Update) => post.hasPhoto ? `/api/gopsuc/photos/${post.slug}/${post.id}` : post.image ? picture(post.image) : undefined;
export const UPDATE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export function updateDate(created: string) {
  const date = new Date(created.replace(" ","T")+"Z");
  return new Intl.DateTimeFormat("vi-VN",{dateStyle:"long",timeZone:"Asia/Ho_Chi_Minh"}).format(date);
}
export const publicBase = () => process.env.SITE_URL || "http://localhost:3100";
