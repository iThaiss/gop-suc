import {PinPicker} from "../../components/pin-picker";
import Link from "next/link";
import {cookies} from "next/headers";
import {memberSessionCookie} from "../../lib/member-account";
import {memberId} from "../../lib/member-account.server";
import {myCreator,myProjects} from "../../lib/community.server";
import {HubForm,ProposalForm} from "../../components/hub";

export default async function Studio(){
  const member=await memberId((await cookies()).get(memberSessionCookie)?.value);
  if(!member)return <section className="shell narrow stack studio-start"><h1>Tạo chiến dịch</h1>
    <ol>
      <li><b>Giới thiệu tổ chức</b><p>Chuẩn bị tên, mô tả ngắn và đường dẫn minh chứng hoạt động.</p></li>
      <li><b>Đề xuất chiến dịch</b><p>Chọn khu vực, ghim vị trí công khai và nêu rõ cách sử dụng kinh phí.</p></li>
      <li><b>Gửi duyệt</b><p>Theo dõi phản hồi trong tài khoản. Khi được duyệt, bạn có thể đăng cập nhật cho người theo dõi.</p></li>
    </ol><Link className="button" href="/tai-khoan?tao=1">Đăng nhập hoặc đăng ký</Link></section>;
  const org=await myCreator(member);
  const campaigns=org?await myProjects(org.id):[];
  return <section className="shell narrow stack studio">
    <Link href="/tai-khoan">← Của tôi</Link>
    <h1>{org&&org.state!=="declined"?"Tạo chiến dịch":"Hồ sơ tổ chức"}</h1>
    {org?.state==="declined"&&<p role="alert">Cần sửa: {org.feedback}</p>}
    {(!org||org.state==="declined")?<HubForm data={{action:"creator"}} label="Gửi hồ sơ">
      <label>Tên công khai<input name="label" minLength={2} maxLength={60} required defaultValue={org?.label}/></label>
      <label>Giới thiệu công khai<textarea name="bio" minLength={10} maxLength={400} required defaultValue={org?.bio}/></label>
      <label>Minh chứng cho quản trị viên<textarea name="proof" minLength={8} maxLength={400} required placeholder="Trang giới thiệu tổ chức, dự án đã làm…"/></label>
      <small>Không gửi giấy tờ tùy thân, thông tin ngân hàng hay dữ liệu riêng tư.</small>
    </HubForm>:<>
      {org.state==="verified"?<Link href={"/to-chuc/"+org.id}>✓ {org.label}</Link>:<p>{org.label} · Hồ sơ chờ xác minh. Bạn có thể gửi đề xuất trước.</p>}
      {campaigns.length?<details className="panel"><summary>Tạo đề xuất mới</summary><ProposalForm/></details>:<ProposalForm/>}
    </>}
    {campaigns.length>0&&<h2>Đề xuất của tôi</h2>}
    {campaigns.map(c=><article className="panel stack" key={c.slug}>
      <h3>{c.title}</h3>
      {c.state==="approved"?<><Link href={"/chien-dich/"+c.slug}>Xem chiến dịch</Link>
        <HubForm data={{action:"setPin",slug:c.slug}} label="Lưu vị trí"><PinPicker initial={c.current_pin} area={c.location}/></HubForm>
        <details><summary>Đăng cập nhật cho người theo dõi</summary><HubForm data={{action:"news",slug:c.slug}} label="Công bố">
          <label>Tiêu đề<input required minLength={4} maxLength={90} name="title"/></label>
          <label>Nội dung công khai<textarea required minLength={12} maxLength={600} name="body"/></label>
        </HubForm></details></>:c.state==="pending"?<p>Chờ duyệt</p>:<>
          <p>Cần sửa: {c.feedback}</p>
          {org?.state!=="declined"&&<details><summary>Sửa và gửi lại</summary><ProposalForm revision={{...c}}/></details>}
        </>}
    </article>)}
  </section>
}
