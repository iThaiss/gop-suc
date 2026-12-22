"use client";

export default function PageError({retry}:{retry:()=>void}){
  return <section className="shell narrow stack" role="alert">
    <h1>Chưa tải được trang</h1>
    <p>Nếu vừa gửi khoản góp, hãy kiểm tra phiếu trước khi gửi lại.</p>
    <div className="row">
      <button className="button" onClick={()=>retry()}>Thử tải lại</button>
      <a className="button outline" href="/tra-cuu">Tra phiếu</a>
    </div>
  </section>;
}
