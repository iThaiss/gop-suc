import {validPin} from "../../../lib/coordinates";
import {memberSessionCookie} from "../../../lib/member-account";
import {sandbox} from "../../../lib/sepay.server";
import {testMemo} from "../../../lib/db";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { categories, covers, MAX_DEMO_CASH, MIN_DEMO_CASH, type HandoffReceipt } from "../../../lib/domain";
import { canManageCampaign } from "../../../lib/coordination";
import { bookVolunteer, campaign, campaignImpact, campaigns, cancelVolunteer, checkInVolunteer, confirmCash, contribute, all, get, manage, needs, receipt, recordDelivery, recordExpense, ReceiptAccessError, RuleError, volunteerBooking, volunteerShifts } from "../../../lib/db";
import { receiptPath } from "../../../lib/receipt-access";
import { findMatches, topics } from "../../../lib/match";
import { demoCashAmountIssue, parseAssist, resolveAssist } from "../../../lib/assist";
import { assistFiltersSchema } from "../../../lib/assist-input";
import { openRouterConfig, openRouterInterpret, potentiallyPrivate } from "../../../lib/openrouter-assist.server";
import { hash, staffDigest, sessionCookie as cookie, sessionRole } from "../../../lib/session";
import { encodeUpdateImage, readPhotoForm, UploadError } from "../../../lib/update-image";
import { takeAiSlot } from "../../../lib/request-limits.server";

export const dynamic = "force-dynamic";
const json = (value: unknown, status = 200) => NextResponse.json(value,{status,headers:{"Cache-Control":"no-store"}});
const string = (max: number) => z.string().trim().min(1).max(max);
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(70);
const code = z.string().regex(/^[a-f0-9]{32}$/);
const actionToken = z.string().regex(/^[a-f0-9]{64}$/).optional();
const amount = z.number().int().min(1).max(MAX_DEMO_CASH);
const rowId=z.number().int().positive().max(2_147_483_647);
const manageCommon = {slug};
const pin=z.string().trim().max(48).refine(validPin);
const campaignFields = {pin:pin.optional(),title:string(100),description:string(900),category:z.enum(categories),location:string(60),cover:z.enum(covers),goal:amount};
const updateSchema = z.object({action:z.literal("update"),slug,title:string(100),body:string(900),image:z.enum(["",...covers])});
const expenseSchema = z.object({action:z.literal("expense"),slug,title:string(100),amount,evidence:string(400)});
const expensePhotoSchema = expenseSchema.extend({amount:z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(amount),publishPhoto:z.literal("yes")});
const assistInput=z.discriminatedUnion("source",[
  z.strictObject({source:z.literal("query"),query:string(220),ai:z.literal(true).optional()}),
  z.strictObject({source:z.literal("filters"),filters:assistFiltersSchema}),
]);
const schema = z.discriminatedUnion("action",[
  z.object({action:z.literal("contribute"),savePrivate:z.boolean().optional(),sepay:z.boolean().optional(), slug, kind:z.enum(["cash","goods"]), amount, needId:rowId.optional(), pointRevision:z.number().int().min(0).max(2_147_483_647).optional(), anonymous:z.boolean(), name:z.string().trim().max(60).optional(), note:z.string().trim().max(240).optional()}),
  z.object({action:z.literal("confirm"),code,actionToken}),
  z.object({action:z.literal("lookup"),code,withImpact:z.boolean().optional()}),
  z.object({action:z.literal("bookVolunteer"),savePrivate:z.boolean().optional(),slug,shiftId:z.number().int().positive()}),
  z.object({action:z.literal("cancelVolunteer"),code,actionToken}),
  z.object({action:z.literal("match"),query:string(220)}),
  z.object({action:z.literal("assist"),input:assistInput}),
  z.object({action:z.literal("login"),role:z.enum(["admin","organizer"]),password:string(200)}),
  z.object({action:z.literal("logout")}),
  z.object({action:z.literal("create"),...manageCommon,...campaignFields}),
  z.object({action:z.literal("editDraft"),...manageCommon,...campaignFields}),
  z.object({action:z.literal("setPin"),slug,pin}),
  z.object({action:z.literal("publish"),...manageCommon}),
  z.object({action:z.literal("close"),...manageCommon}),
  z.object({action:z.literal("addShift"),slug,title:string(100),location:string(120),startLocal:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),capacity:z.number().int().min(1).max(1000)}),
  z.object({action:z.literal("need"),...manageCommon,name:string(100),unit:string(30),target:z.number().int().min(1).max(100_000),handoff:string(180),topic:z.enum(topics.map(t=>t.id).filter(id=>id!=="money"))}),
  z.object({action:z.literal("savePoint"),slug,needId:rowId,pointName:string(100),address:string(180),hours:string(120),publishPoint:z.literal("yes"),mapEnabled:z.literal("yes").optional()}),
  z.object({action:z.literal("recordDelivery"),slug,needId:rowId,quantity:z.number().int().min(1).max(100_000),title:string(100),day:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),updateId:z.union([rowId,z.literal(0)]).optional()}),
  z.object({action:z.literal("checkInVolunteer"),slug,code}),
  updateSchema,
  expenseSchema,
  z.object({action:z.literal("hideExpensePhoto"),slug,expenseId:z.number().int().positive().max(2_147_483_647)}),
  z.object({action:z.literal("handoffLookup"),slug,code}),
  z.object({action:z.literal("receive"),...manageCommon,code,actual:z.number().int().min(1).max(100_000)}),
  z.object({action:z.literal("cancel"),...manageCommon,code}),
]);

async function rateLimit(request: NextRequest, action: string) {
  const identity = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
  const key = hash(`${identity}:${action}`).toString("hex");
  const now = Date.now();
  await all("DELETE FROM limits WHERE until<?",now);
  const row = await get(`
    INSERT INTO limits(key,count,until) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN limits.until<? THEN 1 ELSE limits.count+1 END,
    until=CASE WHEN limits.until<? THEN excluded.until ELSE limits.until END RETURNING count
  `,key,now + 60_000,now,now);
  return Number(row?.count) <= (action === "login" ? 8 : action === "bookVolunteer" ? 10 : action === "update-photo" ? 12 : action === "contribute" ? 20 : 60);
}

export async function POST(request: NextRequest) {
  const host = request.headers.get("host") || request.nextUrl.host;
  const expectedOrigin = new URL(process.env.SITE_URL || `${request.nextUrl.protocol}//${host}`).origin;
  if (request.headers.get("origin") !== expectedOrigin) return json({error:"Nguồn yêu cầu không hợp lệ."},403);
  const suppliedKey=request.headers.get("idempotency-key");
  const attempt=suppliedKey?.match(/^(?:([a-f0-9]{64})|"([a-f0-9]{64})")$/);
  if(suppliedKey!==null&&!attempt) return json({error:"Mã gửi lại không hợp lệ."},400);
  const libraryToken=request.cookies.get(memberSessionCookie)?.value||"expired";
  const requestKey=attempt?.[1]??attempt?.[2];
  const token = request.cookies.get(cookie)?.value;
  if (request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
    const role = await sessionRole(token);
    if (!role) return json({error:"Phiên đăng nhập đã hết hạn."},401);
    if (!await rateLimit(request,"update-photo")) return json({error:"Bạn thao tác quá nhanh. Thử lại sau một phút."},429);
    try {
      const form = await readPhotoForm(request);
      const photos = form.getAll("photo");
      if (photos.length!==1 || !(photos[0] instanceof File)) return json({error:"Chọn đúng một ảnh để tải lên."},400);
      if (form.get("action")==="expense") {
        if (role!=="admin") return json({error:"Chỉ quản trị viên có thể công khai chứng từ chi."},403);
        const parsed=expensePhotoSchema.safeParse(Object.fromEntries(form));
        if (!parsed.success) return json({error:form.get("publishPhoto")!=="yes"?"Xác nhận ảnh đã che thông tin riêng tư trước khi công khai.":"Kiểm tra lại nội dung khoản chi và ảnh chứng từ."},400);
        const {slug: target,title,amount,evidence}=parsed.data;
        await recordExpense(role,target,{title,amount,evidence},await encodeUpdateImage(photos[0]),requestKey);
      } else {
        const post=updateSchema.safeParse(Object.fromEntries(form));
        if (!post.success) return json({error:"Kiểm tra lại nội dung và ảnh cập nhật."},400);
        const {slug: postSlug, action, ...fields}=post.data;
        const target=await campaign(postSlug);
        if (!target || (role!=="admin" && target.owner!==role)) return json({error:"Bạn không có quyền với chiến dịch này."},403);
        await manage(role,postSlug,action,fields,await encodeUpdateImage(photos[0]));
      }
      return json({ok:true},201);
    } catch (error) {
      if (error instanceof UploadError) return json({error:error.message},error.status);
      if (error instanceof RuleError) return json({error:error.message},409);
      console.error("Góp Sức photo upload failed",error instanceof Error ? error.message : "");
      return json({error:"Chưa đăng được ảnh. Vui lòng thử lại."},500);
    }
  }
  let data: unknown;
  try {
    const source = await request.text();
    if (source.length > 6000) return json({error:"Yêu cầu quá dài."},413);
    data = JSON.parse(source);
  } catch {
    return json({error:"Yêu cầu không hợp lệ."},400);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) return json({error:"Kiểm tra lại dữ liệu đã nhập."},400);
  const input = parsed.data;
  if (!await rateLimit(request,input.action)) return json({error:"Bạn thao tác quá nhanh. Thử lại sau một phút."},429);
  try {
    switch (input.action) {
      case "contribute": {
        if(input.sepay&&(input.kind!=="cash"||!sandbox()))return json({error:"SePay thử nghiệm chưa sẵn sàng."},400);
        if (input.kind==="cash" && input.amount < MIN_DEMO_CASH) return json({error:"Số tiền tối thiểu là 1.000 ₫."},400);
        if (!input.anonymous && input.kind==="cash" && !input.name) return json({error:"Nhập tên hiển thị hoặc chọn ẩn danh."},400);
        const {gift,actionToken} = await contribute({...input,name:input.anonymous || input.kind==="goods" ? undefined : input.name},requestKey,input.savePrivate?libraryToken:undefined);
        const qr = actionToken ? await QRCode.toDataURL(new URL(receiptPath(gift.code,actionToken),expectedOrigin).href,{width:320,margin:4}) : null;
        return json({gift,qr,actionToken,memo:input.sepay?"SEVQR "+testMemo(gift.code):undefined},201);
      }
      case "confirm": return json(await confirmCash(input.code,input.actionToken));
      case "lookup": {
        const gift=await receipt(input.code);
        if (gift) return json(input.withImpact ? {gift,impact:await campaignImpact(gift.slug)} : {gift});
        const booking=await volunteerBooking(input.code);
        if (!booking) return json({error:"Không tìm thấy mã tra cứu."},404);
        return json(input.withImpact ? {booking,impact:await campaignImpact(booking.slug)} : {booking});
      }
      case "handoffLookup": {
        const role=await sessionRole(token);
        if(!role) return json({error:"Phiên đăng nhập đã hết hạn."},401);
        const missing=()=>json({error:"Không tìm thấy phiếu hiện vật trong chiến dịch đang chọn."},404);
        const selected=await campaign(input.slug);
        if(!selected||!canManageCampaign(role,selected)) return missing();
        const gift=await receipt(input.code);
        if(!gift||gift.kind!=="goods"||gift.slug!==selected.slug) return missing();
        const {code:receiptCode,slug:campaignSlug,amount,status,actual,needName,unit,handoff,handoff_revision,point_name,point_address,point_hours,point_map,point_revision}=gift;
        const result:HandoffReceipt={code:receiptCode,slug:campaignSlug,amount,status,actual,needName,unit,handoff,handoff_revision,point_name,point_address,point_hours,point_map,point_revision};
        return json({handoff:result});
      }
      case "bookVolunteer": return json(await bookVolunteer(input.slug,input.shiftId,requestKey,input.savePrivate?libraryToken:undefined),201);
      case "cancelVolunteer": return json({booking:await cancelVolunteer(input.code,input.actionToken)});
      case "match": return json(findMatches(input.query,await needs()));
      case "assist": {
        const now=Date.now();
        let fallback="";
        if(input.input.source==="query"&&input.input.ai&&!demoCashAmountIssue(input.input.query)) {
          const {query}=input.input;
          const config=openRouterConfig();
          if(potentiallyPrivate(query)) fallback="Câu có thể chứa thông tin riêng tư nên chưa được gửi cho AI. Đang dùng bộ lọc của Góp Sức.";
          else if(!config) fallback="AI mở rộng chưa bật. Đang dùng bộ lọc của Góp Sức.";
          else {
            try {
              if(!await takeAiSlot(request.headers,now)) fallback="AI đã chạm giới hạn lượt thử. Đang dùng bộ lọc của Góp Sức.";
              else {
                const proposal=await openRouterInterpret(query,config,now,request.signal);
                if(proposal) return json({...proposal,reviewRequired:true,notes:proposal.needsTime?["Câu này chưa rõ lịch tình nguyện. Hãy chọn ngày hoặc buổi trước khi tìm."]:[],goods:[],volunteer:[],cash:[],gaps:[]});
              }
            } catch { /* If quota storage is unavailable, never call the paid service. */ }
            fallback||="AI chưa đọc được câu này. Đang dùng bộ lọc của Góp Sức.";
          }
        }
        const active=(await campaigns()).filter(campaign=>campaign.status==="active");
        const interpreted=input.input.source==="query" ? parseAssist(input.input.query,active.map(campaign=>campaign.location),now) : {filters:input.input.filters,notes:[],needsTime:false};
        const {filters,needsTime}=interpreted;
        const [inventory,shifts]=await Promise.all([
          filters.modes.includes("goods")&&filters.items.length?needs():[],
          filters.modes.includes("volunteer")&&!needsTime?Promise.all(active.map(campaign=>volunteerShifts(campaign.slug))):[],
        ]);
        return json({...interpreted,notes:fallback?[fallback,...interpreted.notes]:interpreted.notes,...resolveAssist(filters,active,inventory,shifts.flat(),now,needsTime)});
      }
      case "login": {
        const configured = input.role==="admin" ? process.env.ADMIN_PASSWORD : process.env.ORGANIZER_PASSWORD;
        const expected = configured || (process.env.NODE_ENV==="development" ? `gopsuc-${input.role}-demo` : "");
        if (expected.length < 12 || !timingSafeEqual(hash(input.password),hash(expected))) return json({error:"Vai trò hoặc mật khẩu không đúng."},401);
        await all("DELETE FROM sessions WHERE until<?",Date.now());
        if (token) await all("DELETE FROM sessions WHERE token=?",staffDigest(token));
        const nextToken=randomBytes(32).toString("hex");
        await all("INSERT INTO sessions VALUES(?,?,?)",staffDigest(nextToken),input.role,Date.now()+8*3600_000);
        const result=json({role:input.role});
        result.cookies.set(cookie,nextToken,{httpOnly:true,secure:expectedOrigin.startsWith("https:"),sameSite:"strict",path:"/",maxAge:8*3600});
        return result;
      }
      case "logout": {
        if (token) await all("DELETE FROM sessions WHERE token=?",staffDigest(token));
        const result=json({ok:true});
        result.cookies.delete(cookie);
        return result;
      }
      case "expense": {
        const role=await sessionRole(token);
        if(!role) return json({error:"Phiên đăng nhập đã hết hạn."},401);
        await recordExpense(role,input.slug,input,undefined,requestKey);
        return json({ok:true});
      }
      case "recordDelivery": {
        const role=await sessionRole(token);
        if(!role) return json({error:"Phiên đăng nhập đã hết hạn."},401);
        await recordDelivery(role,input.slug,input,requestKey);
        return json({ok:true});
      }
      case "checkInVolunteer": {
        const role=await sessionRole(token);
        if(!role) return json({error:"Phiên đăng nhập đã hết hạn."},401);
        return json(await checkInVolunteer(role,input.slug,input.code));
      }
      default: {
        const role=await sessionRole(token);
        if (!role) return json({error:"Phiên đăng nhập đã hết hạn."},401);
        const {action,slug:campaignSlug,...fields}=input;
        await manage(role,campaignSlug,action,fields);
        return json({ok:true});
      }
    }
  } catch (error) {
    if (error instanceof ReceiptAccessError) return json({error:error.message},403);
    if (error instanceof RuleError) return json({error:error.message},409);
    console.error("Góp Sức request failed", error instanceof Error ? error.message : "");
    return json({error:"Có lỗi khi xử lý. Vui lòng thử lại."},500);
  }
}
