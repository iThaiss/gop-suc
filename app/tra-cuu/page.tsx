import { cookies } from "next/headers";
import { Lookup } from "../../components/client";
import { get } from "../../lib/db";
import { memberSessionCookie } from "../../lib/member-account";
import { memberId } from "../../lib/member-account.server";

export const metadata={title:"Tra phiếu"};
export const dynamic="force-dynamic";

export default async function LookupPage({searchParams}: {searchParams:Promise<{ma?:string}>}) {
  const {ma}=await searchParams;
  const [sample,logged]=await Promise.all([
    get<{code:string}>("SELECT code FROM receipts WHERE status='confirmed' ORDER BY created ASC LIMIT 1")
      .then(row=>row??get<{code:string}>("SELECT code FROM receipts ORDER BY created ASC LIMIT 1"))
      .catch(()=>undefined),
    memberId((await cookies()).get(memberSessionCookie)?.value).then(Boolean).catch(()=>false),
  ]);
  return <section className="shell narrow lookup-page">
    <header className="lookup-head">
      <h1>Tra phiếu</h1>
      <p>Kiểm tra trạng thái khoản ủng hộ tiền, lịch hẹn bàn giao hiện vật hoặc ca tình nguyện đã đăng ký.</p>
    </header>
    <Lookup
      initialCode={typeof ma==="string" && /^[a-fA-F0-9]{32}$/.test(ma)?ma.toLowerCase():""}
      sampleCode={sample?.code}
      loggedIn={logged}
    />
  </section>;
}
