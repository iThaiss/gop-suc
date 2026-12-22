import Link from "next/link";
import {MapPinOff} from "lucide-react";

export default function NotFound(){
  return <section className="shell narrow stack">
    <MapPinOff size={36} color="var(--forest)" aria-hidden="true"/>
    <h1>Không tìm thấy trang</h1>
    <p>Liên kết có thể đã thay đổi hoặc nội dung chưa được công bố.</p>
    <div className="row">
      <Link className="button" href="/#chien-dich">Tìm chiến dịch</Link>
      <Link className="button outline" href="/tra-cuu">Tra phiếu</Link>
    </div>
  </section>;
}
