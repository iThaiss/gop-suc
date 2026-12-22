import {notFound} from "next/navigation";
import {cookies} from "next/headers";
import {memberSessionCookie} from "../../../lib/member-account";
import {memberId,memberProfile} from "../../../lib/member-account.server";
import {awards} from "../../../lib/community.server";
import {vietnamTime} from "../../../lib/domain";
import {PrintButton} from "../../../components/security-tools";
export default async function Certificate({params}:{params:Promise<{code:string}>}){
  const token=(await cookies()).get(memberSessionCookie)?.value;
  const id=await memberId(token),profile=await memberProfile(token);
  if(!id||!profile)notFound();
  const {code}=await params;
  const b=(await awards(id)).find(x=>x.code===code);
  if(!b)notFound();
  return <article className="shell certificate stack"><strong>GÓP SỨC · CHỨNG NHẬN TÌNH NGUYỆN</strong>
    <h1>{profile.display_name}</h1><p>Đã tham gia {b.title}</p><h2>{b.project}</h2>
    <p>{b.location} · {vietnamTime(b.startsAt)}</p><small>Bản mô phỏng của đồ án · Không có giá trị xác nhận chính thức</small><PrintButton/></article>
}
