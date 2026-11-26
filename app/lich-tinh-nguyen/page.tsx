import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Map as MapIcon } from "lucide-react";
import { VolunteerAgenda } from "../../components/volunteer-agenda";
import { campaigns, publicOpenShifts } from "../../lib/db";
import { agendaEntries, vietnamDay } from "../../lib/volunteer-agenda";

export const metadata:Metadata={title:"Lịch tình nguyện",description:"Xem ca Góp Sức còn chỗ theo ngày và khu vực."};
export const dynamic="force-dynamic";

export default async function AgendaPage() {
  const now=new Date();
  const [rows,shifts]=await Promise.all([campaigns(),publicOpenShifts(now.toISOString())]);
  return <div className="shell agenda-page">
    <section className="agenda-hero">
      <span><CalendarDays size={17} aria-hidden="true"/> Góp thời gian</span>
      <h1>Lịch tình nguyện</h1>
      <p>Chọn ngày bạn rảnh, xem ca còn chỗ và mở đúng biểu mẫu đăng ký.</p>
      <Link className="agenda-back" href="/?kieu=ban-do&cach=tinh-nguyen#chien-dich"><MapIcon size={17} aria-hidden="true"/> Khám phá trên bản đồ</Link>
    </section>
    <VolunteerAgenda entries={agendaEntries(rows,shifts,now.getTime())} today={vietnamDay(now.getTime())}/>
  </div>;
}
