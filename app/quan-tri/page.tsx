import {StaffDirectory,StaffReport} from "../../components/staff-directory";
import {PinPicker} from "../../components/pin-picker";
import {ReviewBoard} from "../../components/review-board";
import Link from "next/link";
import { cookies } from "next/headers";
import { ClipboardCheck, HandHeart, Package, Plus, Wallet } from "lucide-react";
import { ActionForm,StaffFields } from "../../components/admin";
import { AttendanceDesk } from "../../components/attendance-desk";
import { CoordinationBoard } from "../../components/coordination-board";
import { HandoffActions, HandoffFinder } from "../../components/handoff-finder";
import { HandoffPoint } from "../../components/handoff-point";
import { JournalDraftFields } from "../../components/journal-draft";
import { Share } from "../../components/client";
import { campaigns, expenses, GOODS_PAGE_SIZE, needs, pendingCounts, pendingGoods, updates, volunteerShifts } from "../../lib/db";
import { categories, covers, coverLabels, expensePhotoPath, money, shiftSharePath, vietnamTime, vnToday, type Campaign } from "../../lib/domain";
import { topics } from "../../lib/match";
import { sessionCookie, sessionRole } from "../../lib/session";
import { canManageCampaign, coordinationTasks, journalDraft } from "../../lib/coordination";

export const metadata={title:"Quản trị"};
export const dynamic="force-dynamic";

const status={draft:"Chờ duyệt",active:"Đang nhận",closed:"Đã đóng"};
const tabs={overview:"Tổng quan",handoff:"Bàn giao",volunteer:"Tình nguyện",journal:"Nhật ký & thu chi"} as const;
type Tab=keyof typeof tabs;

function adminPath(slug: string, tab: Tab = "overview", page = 1) {
  return "/quan-tri?" + new URLSearchParams({chien:slug, muc:tab, ...(page>1?{trang:String(page)}:{})});
}

function CoverChoice({optional=false, value}: {optional?:boolean;value?:string}) {
  return <select name={optional?"image":"cover"} defaultValue={value}>{optional&&<option value="">Không đính kèm ảnh</option>}{covers.map(c=><option key={c} value={c}>{coverLabels[c]}</option>)}</select>;
}

function CampaignFields({campaign}: {campaign?:Campaign}) {
  return <>
    <label>Tên chiến dịch<input name="title" required maxLength={100} defaultValue={campaign?.title}/></label>
    {!campaign && <label>Mã trên URL<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={70} placeholder="vi-du-chien-dich"/></label>}
    <label>Mô tả<textarea name="description" required maxLength={900} defaultValue={campaign?.description}/></label>
    <div className="admin-fields">
      <label>Chủ đề<select name="category" defaultValue={campaign?.category}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Khu vực<input name="location" required maxLength={60} defaultValue={campaign?.location}/></label>
      <label>Ảnh bìa<CoverChoice value={campaign?.cover}/></label>
      <label>Mục tiêu (₫)<input type="number" name="goal" min="1" max="1000000000" required defaultValue={campaign?.goal}/></label>
    </div>
    <PinPicker initial={campaign?.pin} area={campaign?.location}/>
  </>;
}

export default async function Admin({searchParams}: {searchParams:Promise<{chien?:string;muc?:string;trang?:string}>}) {
  const role=await sessionRole((await cookies()).get(sessionCookie)?.value);
  if (!role) return <section className="shell narrow"><h1>Quản trị chiến dịch</h1><ActionForm action="login" label="Đăng nhập">
    <StaffFields/>
    {process.env.NODE_ENV==="development" && !process.env.ADMIN_PASSWORD && !process.env.ORGANIZER_PASSWORD && <small>Demo cục bộ: gopsuc-organizer-demo hoặc gopsuc-admin-demo.</small>}
  </ActionForm></section>;

  const params=await searchParams;
  const rows=(await campaigns(false)).filter(c=>canManageCampaign(role,c));
  const selected=rows.find(c=>c.slug===params.chien)??rows[0];
  const tab=(Object.keys(tabs) as Tab[]).find(key=>key===params.muc)??"overview";
  const showBoard=!params.chien;
  const counts=await pendingCounts();
  const directory=rows.map(({slug,title,status,location,goal,received,spent})=>({slug,title,status,location,goal,received,spent,waiting:counts.get(slug)??0}));
  const queued=rows.reduce((total,c)=>total+(counts.get(c.slug)??0),0);
  const count=selected ? counts.get(selected.slug)??0 : 0;
  const pages=Math.max(1,Math.ceil(count/GOODS_PAGE_SIZE));
  const page=Math.min(pages,Math.max(1,Math.floor(Number(params.trang)||1)));
  const [queue,items,posts,bills,shifts,boardShifts]=await Promise.all([
    selected&&tab==="handoff" ? pendingGoods(selected.slug,(page-1)*GOODS_PAGE_SIZE) : [],
    selected&&(tab==="overview"||tab==="journal"||tab==="handoff") ? needs(selected.slug) : [],
    selected&&(tab==="journal"||tab==="handoff") ? updates(selected.slug) : [],
    selected&&tab==="journal" ? expenses(selected.slug) : [],
    selected&&tab==="volunteer" ? volunteerShifts(selected.slug) : [],
    showBoard ? Promise.all(rows.filter(row=>row.status==="active").map(row=>volunteerShifts(row.slug))) : [],
  ]);

  return <div className="shell admin">
    <div className="section-head"><div><h1>Quản trị chiến dịch</h1><p>{role==="admin"?"Quản trị viên":"Người tổ chức"}</p></div><div className="row">{!showBoard&&<Link className="button outline" href="/quan-tri#ban-dieu-phoi">Bàn điều phối</Link>}<ActionForm action="logout" label="Đăng xuất" tone="secondary"/></div></div>
    <div className="admin-stats" aria-label="Tổng quan chiến dịch">
      <div><HandHeart size={23}/><span><strong>{rows.filter(c=>c.status==="active").length}</strong>Đang nhận góp</span></div>
      <div><ClipboardCheck size={23}/><span><strong>{rows.filter(c=>c.status==="draft").length}</strong>Chờ duyệt</span></div>
      <div><Package size={23}/><span><strong>{queued}</strong>Phiếu chờ bàn giao</span></div>
    </div>
    <div className="staff-jumps"><a href="#danh-sach">Chọn chiến dịch</a>{selected&&<a href="#cong-viec">Đến khu vực xử lý</a>}</div>
    {showBoard&&<StaffReport items={directory}/>}
    {role==="admin"&&showBoard&&<ReviewBoard rows={rows}/>}
    {showBoard&&<CoordinationBoard role={role} tasks={coordinationTasks(role,rows,counts,boardShifts.flat())}/>}
    <div className="admin-grid">
      <aside className="panel admin-sidebar" id="danh-sach">
        <h2>Chiến dịch của bạn</h2>
        <StaffDirectory items={directory} selected={selected?.slug}/>
        <details className="admin-disclosure"><summary><Plus size={18}/> Tạo chiến dịch</summary>
          <ActionForm action="create" label="Lưu bản chờ duyệt" numeric={["goal"]}><CampaignFields/></ActionForm>
        </details>
      </aside>
      {selected && <section id="cong-viec" className="panel admin-workspace" key={selected.slug}>
        <div className="admin-campaign-head">
          <div><span className={"admin-state "+selected.status}>{status[selected.status]}</span><h2>{selected.title}</h2><p>{selected.location} · {selected.category}</p></div>
          {selected.status!=="draft"&&<Link className="button outline" href={"/chien-dich/"+selected.slug}>Xem trang chiến dịch</Link>}
        </div>
        <nav className="filters admin-tabs" aria-label="Nghiệp vụ chiến dịch">{(Object.keys(tabs) as Tab[]).map(key=><Link key={key} aria-current={key===tab?"true":undefined} href={adminPath(selected.slug,key)+"#cong-viec"}>{tabs[key]}{key==="handoff" && count>0 ? " ("+count+")" : ""}</Link>)}</nav>
        {tab==="overview" && <>
          <div className="admin-money"><Wallet size={20}/><dl className="ledger"><div><dt>Đã nhận</dt><dd>{money(selected.received)}</dd></div><div><dt>Đã chi</dt><dd>{money(selected.spent)}</dd></div><div><dt>Còn lại</dt><dd>{money(selected.received-selected.spent)}</dd></div></dl></div>
          <p>{selected.description}</p>
          {selected.status==="active"&&<ActionForm action="setPin" slug={selected.slug} label="Lưu vị trí">
            <PinPicker initial={selected.pin} area={selected.location} demo={!!selected.pin_demo}/>
          </ActionForm>}
          {selected.status==="draft" && <details className="admin-disclosure" id="duyet"><summary>Chỉnh sửa bản chờ duyệt</summary>
            <ActionForm action="editDraft" slug={selected.slug} label="Lưu thay đổi" numeric={["goal"]}><CampaignFields campaign={selected}/></ActionForm>
          </details>}
          {role==="admin" && selected.status==="draft" && <ActionForm slug={selected.slug} action="publish" label="Duyệt và công bố"/>}
          {role==="admin" && selected.status==="active" && <details className="admin-disclosure"><summary>Đóng chiến dịch</summary><p>Trang kết quả vẫn xem được. Chiến dịch sẽ ngừng nhận khoản góp mới.</p><ActionForm slug={selected.slug} action="close" label="Xác nhận đóng" tone="secondary"/></details>}
          <h3>Nhu cầu hiện vật</h3>
          {items.length ? <ul className="admin-need-list">{items.map(item=><li key={item.id}><b>{item.name}</b><span>{item.received}/{item.target} {item.unit} đã nhận · {item.pledged} đã hẹn</span></li>)}</ul> : <p>Chưa có nhu cầu.</p>}
          {selected.status!=="closed"&&<details className="admin-disclosure"><summary><Plus size={18}/> Thêm nhu cầu</summary>
            <ActionForm action="need" slug={selected.slug} label="Thêm nhu cầu" numeric={["target"]}>
              <label>Tên hiện vật<input name="name" maxLength={100} required/></label><div className="admin-fields"><label>Đơn vị<input name="unit" maxLength={30} required/></label><label>Số lượng cần<input name="target" type="number" min="1" max="100000" required/></label></div>
              <label>Nơi và giờ nhận<input name="handoff" maxLength={180} required/></label><label>Nhóm tìm kiếm<select name="topic">{topics.filter(t=>t.id!=="money").map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
            </ActionForm>
          </details>}
        </>}
        {tab==="handoff" && <>
          <h3 id="ban-giao">Bàn giao hiện vật</h3>
          <HandoffFinder slug={selected.slug}/>
          <h4>Hiện vật chờ bàn giao</h4>{queue.map(g=><details className="admin-disclosure" key={g.code}>
            <summary>{g.needName} · hẹn {g.amount} {g.unit}</summary><HandoffPoint point={g} fallback={g.handoff} compact/><small>Mã <code>{g.code}</code></small>
            <HandoffActions gift={{...g}}/>
          </details>)}{!queue.length&&<p>Chưa có lịch hẹn bàn giao.</p>}
          {pages>1&&<nav className="filters admin-pages" aria-label="Các trang phiếu bàn giao">
            {page>1&&<Link href={adminPath(selected.slug,tab,page-1)}>Trang trước</Link>} <span>Trang {page}/{pages}</span> {page<pages&&<Link href={adminPath(selected.slug,tab,page+1)}>Trang sau</Link>}
          </nav>}
          <section className="operation-block" aria-label="Điểm tiếp nhận công khai">
            <h4>Điểm tiếp nhận công khai</h4><p>Mỗi hiện vật có thể có điểm nhận riêng. Khi đổi địa chỉ hoặc giờ, người đã đặt hẹn sẽ thấy cảnh báo trên phiếu.</p>
            {selected.status!=="closed"&&items.map(item=><details className="admin-disclosure" key={item.id}>
              <summary>{item.name} · {item.point_name??"Chưa cấu hình điểm nhận"}</summary>
              <ActionForm action="savePoint" slug={selected.slug} label="Lưu hướng dẫn công khai" numeric={["needId"]}>
                <input type="hidden" name="needId" value={item.id}/>
                <label>Tên điểm nhận<input name="pointName" required maxLength={100} defaultValue={item.point_name??""}/></label>
                <label>Địa chỉ công khai<input name="address" required maxLength={180} defaultValue={item.point_address??""}/></label>
                <label>Ngày và giờ nhận (giờ Việt Nam)<input name="hours" required maxLength={120} defaultValue={item.point_hours??""}/></label>
                <label className="check"><input type="checkbox" name="mapEnabled" value="yes" defaultChecked={item.point_map===1}/> Bật chỉ đường khi đây là địa điểm thật đã kiểm tra</label>
                <label className="check"><input type="checkbox" name="publishPoint" value="yes" required/> Tôi xác nhận thông tin được phép công khai, không phải địa chỉ riêng</label>
              </ActionForm>
            </details>)}
            {(!items.length||selected.status==="closed")&&<p>{selected.status==="closed"?"Chiến dịch đã đóng, không thể thay đổi điểm nhận.":"Hãy thêm nhu cầu hiện vật trước."}</p>}
          </section>
          {selected.status!=="draft"&&<section className="operation-block" aria-label="Ghi bàn giao tới nơi thụ hưởng">
            <h4>Ghi bàn giao tới nơi thụ hưởng</h4><p>Ghi đợt đã bàn giao thực tế, không phải lúc ban tổ chức vừa nhận đồ. Số này xuất hiện trên trang kết quả.</p>
            {items.some(item=>item.received>(item.delivered??0))?items.filter(item=>item.received>(item.delivered??0)).map(item=><details className="admin-disclosure" key={item.id}>
              <summary>{item.name} · còn {item.received-(item.delivered??0)} {item.unit} để ghi bàn giao</summary>
              <ActionForm action="recordDelivery" slug={selected.slug} label="Công bố mốc bàn giao" numeric={["needId","quantity","updateId"]}>
                <input type="hidden" name="needId" value={item.id}/>
                <label>Tên đợt bàn giao<input name="title" required maxLength={100} placeholder="Ví dụ: Bàn giao đợt 1 cho lớp học"/></label>
                <div className="admin-fields"><label>Số bàn giao ({item.unit})<input type="number" name="quantity" min={1} max={item.received-(item.delivered??0)} required/></label>
                  <label>Ngày bàn giao<input type="date" name="day" max={vnToday()} required/></label></div>
                <label>Bài cập nhật minh chứng (tùy chọn)<select name="updateId"><option value="0">Không đính kèm</option>{posts.map(post=><option value={post.id} key={post.id}>{post.title}</option>)}</select></label>
                <small>Tiêu đề được công khai. Không ghi tên hoặc thông tin liên lạc của người thụ hưởng.</small>
              </ActionForm>
            </details>):<p>Không có hiện vật đã nhận chờ ghi bàn giao.</p>}
            <Link href={`/chien-dich/${selected.slug}/ket-qua`}>Xem trang kết quả công khai</Link>
          </section>}
        </>}
        {tab==="volunteer" && <>
          <h3>Ca tình nguyện</h3>
          {selected.status!=="draft"&&<AttendanceDesk slug={selected.slug}/>}
          {shifts.length ? <ul className="admin-need-list">{shifts.map(shift=><li key={shift.id} id={`ca-${shift.id}`}>
            <div><b>{shift.title}</b><p>{vietnamTime(shift.startsAt)} · {shift.location}</p></div>
            <div className="admin-shift-actions"><span>{shift.reserved}/{shift.capacity} đã giữ chỗ · {shift.attended??0} đã đến</span>
              {selected.status==="active"&&Date.parse(shift.startsAt)>Date.now()&&shift.reserved<shift.capacity&&<Share path={shiftSharePath(selected.slug,shift.id)} title={shift.title} label="Chia sẻ ca"/>}
            </div>
          </li>)}</ul> : <p>Chưa có ca tình nguyện.</p>}
          {selected.status!=="closed" && <details className="admin-disclosure"><summary><Plus size={18}/> Tạo ca</summary>
            <ActionForm action="addShift" slug={selected.slug} label="Lưu ca tình nguyện" numeric={["capacity"]}>
              <label>Tên công việc<input name="title" maxLength={100} required/></label><label>Điểm tập trung<input name="location" maxLength={120} required/></label>
              <div className="admin-fields"><label>Bắt đầu (giờ Việt Nam)<input type="datetime-local" name="startLocal" required/></label><label>Số chỗ<input type="number" name="capacity" min="1" max="1000" required/></label></div>
            </ActionForm>
          </details>}
        </>}
        {tab==="journal" && <>
          <h3>Nhật ký</h3>{posts.length ? <ul className="admin-need-list">{posts.map(post=><li key={post.id}><b>{post.title}</b><span>{post.created.slice(0,10)}</span></li>)}</ul> : <p>Chưa có bài cập nhật.</p>}
          <details className="admin-disclosure"><summary><Plus size={18}/> Đăng cập nhật</summary>
            <ActionForm action="update" slug={selected.slug} label="Đăng bài">
              <JournalDraftFields draft={journalDraft(selected,items)}/><label>Ảnh minh họa<CoverChoice optional/></label>
              <label>Ảnh bàn giao<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"/></label>
              <small>JPEG, PNG hoặc WebP, tối đa 4 MB. Nếu tải ảnh lên, ảnh này sẽ thay ảnh minh họa khi bài xuất hiện công khai.</small>
            </ActionForm>
          </details>
          <h3>Khoản chi đã công bố</h3>{bills.length ? <ul className="admin-need-list">{bills.map(bill=><li key={bill.id}>
            <div><b>{bill.title}</b>{bill.photo_hidden===1&&<small> · Đã ẩn ảnh chứng từ</small>}</div><span>{money(bill.amount)}</span>
            {bill.photo_sha&&<div className="admin-expense-photo"><a href={expensePhotoPath(selected.slug,bill.id)} target="_blank" rel="noreferrer">Xem ảnh công khai</a>
              {role==="admin"&&<details className="admin-disclosure"><summary>Ẩn ảnh</summary><p>Ảnh sẽ ngừng hiển thị trên web. Khoản chi và mô tả vẫn giữ nguyên. Thao tác này không thu hồi bản người xem đã tải trước đó.</p>
                <ActionForm action="hideExpensePhoto" slug={selected.slug} label="Ẩn ảnh công khai" numeric={["expenseId"]} tone="secondary"><input type="hidden" name="expenseId" value={bill.id}/></ActionForm>
              </details>}
            </div>}
          </li>)}</ul> : <p>Chưa có khoản chi.</p>}
          {role==="admin"&&<details className="admin-disclosure"><summary><Plus size={18}/> Ghi khoản chi đã duyệt</summary>
            <ActionForm action="expense" slug={selected.slug} label="Công bố khoản chi" numeric={["amount"]}>
              <label>Hạng mục<input name="title" maxLength={100} required/></label><label>Số tiền (₫)<input name="amount" type="number" min="1" max="1000000000" required/></label><label>Mô tả chứng từ công khai<textarea name="evidence" maxLength={400} required/></label>
              <label>Ảnh chứng từ công khai (tùy chọn)<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"/></label>
              <small>JPEG, PNG hoặc WebP, tối đa 4 MB. Chỉ tải chứng từ mô phỏng đã che thông tin cá nhân, số tài khoản và chữ ký.</small>
              <label className="check"><input type="checkbox" name="publishPhoto" value="yes"/> Tôi đã kiểm tra ảnh và đồng ý công khai.</label>
            </ActionForm>
          </details>}
        </>}
      </section>}
    </div>
  </div>;
}
