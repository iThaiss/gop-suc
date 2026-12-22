"use client";

import Link from "next/link";
import {useState} from "react";
import {Printer} from "lucide-react";
import type {Campaign} from "../lib/domain";
import {money} from "../lib/domain";

type Entry=Pick<Campaign,"slug"|"title"|"location"|"status"|"goal"|"received"|"spent">&{waiting:number};
const labels={active:"Đang nhận",draft:"Chờ duyệt",closed:"Đã đóng"};
const key=(s:string)=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d").trim();

export function StaffDirectory({items,selected}:{items:Entry[];selected?:string}){
  const [query,search]=useState("");
  const [status,choose]=useState("");
  const list=items.filter(c=>(!status||c.status===status)&&key(c.title+" "+c.location+" "+c.slug).includes(key(query)));
  return <div className="staff-directory">
    <div className="staff-filter">
      <input type="search" aria-label="Tìm chiến dịch quản lý" value={query} onChange={e=>search(e.target.value)} placeholder="Tên, mã, khu vực"/>
      <select aria-label="Trạng thái chiến dịch" value={status} onChange={e=>choose(e.target.value)}>
        <option value="">Tất cả ({items.length})</option>
        {Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label} ({items.filter(c=>c.status===id).length})</option>)}
      </select>
    </div>
    <nav aria-label="Chọn chiến dịch">{list.map(c=><Link key={c.slug} aria-current={c.slug===selected?"page":undefined}
      href={"/quan-tri?chien="+encodeURIComponent(c.slug)+"&muc=overview#cong-viec"}>
      <strong>{c.title}</strong><span>{labels[c.status]} · {c.location}{c.waiting>0?" · "+c.waiting+" phiếu hẹn":""}</span>
    </Link>)}</nav>
    {!list.length&&<p role="status">{items.length?"Không có kết quả phù hợp.":"Chưa có chiến dịch."}</p>}
  </div>;
}

export function StaffReport({items}:{items:Entry[]}){
  const rows=items.filter(c=>c.status!=="draft");
  const total=(field:"received"|"spent"|"goal"|"waiting")=>rows.reduce((n,row)=>n+row[field],0);
  if(!rows.length)return null;
  return <details className="staff-report panel">
    <summary>Báo cáo thu chi · {rows.length} chiến dịch</summary>
    <div className="report-body">
      <h2>Góp Sức · Thu chi chiến dịch</h2>
      <p>Số liệu mô phỏng, không gồm bản nháp · Đơn vị: đồng</p>
      <div className="report-scroll" tabIndex={0} role="region" aria-label="Số liệu theo chiến dịch">
        <table>
          <thead><tr><th>Chiến dịch</th><th>Mục tiêu</th><th>Đã nhận</th><th>Đã chi</th><th>Còn lại</th><th>Phiếu chờ bàn giao</th></tr></thead>
          <tbody>{rows.map(c=><tr key={c.slug}>
            <th scope="row"><Link href={"/chien-dich/"+c.slug+"/ket-qua"}>{c.title}</Link></th>
            <td>{money(c.goal)}</td><td>{money(c.received)}</td><td>{money(c.spent)}</td><td>{money(c.received-c.spent)}</td><td>{c.waiting}</td>
          </tr>)}</tbody>
          <tfoot><tr><th scope="row">Tổng cộng</th><td>{money(total("goal"))}</td><td>{money(total("received"))}</td><td>{money(total("spent"))}</td><td>{money(total("received")-total("spent"))}</td><td>{total("waiting")}</td></tr></tfoot>
        </table>
      </div>
      <button type="button" className="button outline" onClick={()=>window.print()}><Printer size={17}/> In hoặc lưu PDF</button>
    </div>
  </details>;
}
