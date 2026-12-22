import test from "node:test";
import assert from "node:assert/strict";
import {campaignChoices} from "../lib/chat.ts";

const rows=[
  {slug:"bep",title:"Bếp ấm cuối tuần",category:"Thực phẩm",location:"Đà Nẵng",received:0,status:"active"},
  {slug:"lop",title:"Lớp học sau mưa",category:"Giáo dục",location:"Quảng Nam",received:1000,status:"active"},
  {slug:"sach",title:"Tủ sách luân phiên",category:"Giáo dục",location:"Huế",received:0,status:"active"},
  {slug:"an",title:"Sách cho em",category:"Giáo dục",location:"Huế",received:0,status:"draft"}
];
test("Thẻ chiến dịch theo đúng thứ tự câu trả lời, chỉ dùng liên kết nội bộ đã công bố",()=>{
  const cards=campaignChoices(rows,"So sánh","Tủ sách luân phiên; Lớp học sau mưa; Sách cho em. https://example.org");
  assert.deepEqual(cards.map(c=>c.href),["/chien-dich/sach","/chien-dich/lop"]);
});
test("Tìm chiến dịch theo chủ đề và khu vực, không thay bằng chiến dịch khác khi không khớp",()=>{
  assert.deepEqual(campaignChoices(rows,"chiến dịch giao duc o hue").map(c=>c.title),["Tủ sách luân phiên"]);
  assert.equal(campaignChoices(rows,"chiến dịch giáo dục ở Đà Nẵng").length,0);
});
