import {ChatSession} from "../components/chat-session";
import {cookies} from "next/headers";
import {memberSessionCookie} from "../lib/member-account";
import {get} from "../lib/db";
import {memberId,memberProfile,savedSlugs} from "../lib/member-account.server";
import {MemberTools,Menu} from "../components/member-tools";
import { ChatDock } from "../components/chat-dock";
import { openRouterConfig } from "../lib/openrouter-assist.server";
import type { Metadata } from "next";
import Link from "next/link";
import { HeartHandshake } from "lucide-react";
import { publicBase } from "../lib/domain";
import "@fontsource-variable/manrope";
import "leaflet/dist/leaflet.css";
import "./style.css";
import "./refresh.css";
import "./simple.css";
import "./hub.css";
import "./pins.css";
import "./finish.css";
import "./workspace.css";

export const metadata: Metadata = {
  metadataBase: new URL(publicBase()),
  title: { default:"Góp Sức · Gây quỹ cộng đồng", template:"%s · Góp Sức" },
  description:"Khám phá chiến dịch cộng đồng, góp tiền hoặc hiện vật và theo dõi kết quả bàn giao.",
  referrer:"no-referrer",
  robots:{index:false,follow:false},
};
export default async function Layout({children}: {children:React.ReactNode}) {
  const token=(await cookies()).get(memberSessionCookie)?.value;
  const user=await memberProfile(token);
  const saved=user?await savedSlugs(token):[];
  const unread=user&&await get("SELECT 1 FROM notices WHERE member_id=? AND seen=0 LIMIT 1",await memberId(token));
  return <html lang="vi"><body><MemberTools name={user?.display_name} saved={saved}>
    <a className="skip" href="#noi-dung">Đến nội dung chính</a>
    <header className="header"><div className="shell nav">
      <Link href="/" className="brand"><span><HeartHandshake size={23}/></span>Góp Sức</Link>
      <small className="demo-mark">Demo</small><Menu unread={!!unread}/>
      <Link href="/tao-chien-dich" className="launch">Tạo chiến dịch</Link>
    </div></header>
    <ChatSession key={user?.username??"guest"}><main id="noi-dung">{children}</main>
    <ChatDock available={Boolean(openRouterConfig())}/></ChatSession>
    <footer><div className="shell foot"><div><b>Góp Sức</b><p>Giao dịch mô phỏng · Không chuyển tiền thật</p></div><nav aria-label="Liên kết cuối trang"><Link href="/?kieu=ban-do#chien-dich">Bản đồ</Link><Link href="/tro-ly">Trợ lý</Link><Link href="/tao-chien-dich">Tổ chức</Link><Link href="/quan-tri">Quản trị</Link></nav></div></footer>
  </MemberTools></body></html>;
}
