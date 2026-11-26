import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptsDiscoveryMode, discoveryHref, discoveryMode, discoveryOffers, emptyOffers } from "../lib/discovery.ts";
import type { Need, VolunteerShift } from "../lib/domain.ts";

const now=Date.parse("2026-11-26T02:00:00.000Z");
const need=(id:number,slug="open",pledged=4):Need=>({id,slug,name:"Vở",unit:"quyển",target:10,received:3,pledged,handoff:"Điểm nhận",topic:"learning"});
const shift=(id:number,slug="open",reserved=4,startsAt="2026-11-27T02:00:00.000Z"):VolunteerShift=>({id,slug,title:"Đóng gói",location:"Điểm tập trung",startsAt,capacity:8,reserved});

test("chỉ đề xuất món còn nhận và ca còn chỗ của chiến dịch đang mở",()=>{
  const offers=discoveryOffers([{slug:"open",status:"active"},{slug:"closed",status:"closed"},{slug:"draft",status:"draft"}],
    [need(1),need(2,"open",7),need(3,"closed"),need(4,"draft")],
    [shift(1),shift(2,"open",8),shift(3,"open",0,new Date(now).toISOString()),shift(4,"closed"),shift(5,"draft"),shift(6,"open",1,"invalid")],now);
  assert.deepEqual([...offers.keys()],["open"]);
  assert.deepEqual(offers.get("open"),{cash:true,goods:[{id:1,name:"Vở",unit:"quyển",remaining:3}],shifts:[{id:1,title:"Đóng gói",startsAt:"2026-11-27T02:00:00.000Z",remaining:4}]});
  assert.equal(acceptsDiscoveryMode(emptyOffers,"tinh-nguyen"),false);
  assert.equal(acceptsDiscoveryMode(emptyOffers,"all"),true);
});

test("URL giữ chủ đề, khu vực và cách góp khi đổi kiểu hiển thị",()=>{
  const params={query:"Quảng Nam",category:"Giáo dục",mode:"hien-vat",region:"quang-nam"} as const;
  const map=new URL(discoveryHref({...params,map:true}),"https://example.invalid");
  const list=new URL(discoveryHref({...params,map:false}),"https://example.invalid");
  assert.equal(map.searchParams.get("kieu"),"ban-do");
  assert.equal(list.searchParams.has("kieu"),false);
  assert.equal(list.searchParams.get("cach"),"hien-vat");
  assert.equal(list.searchParams.get("vung"),"quang-nam");
  assert.equal(list.searchParams.get("q"),"Quảng Nam");
  assert.equal(list.searchParams.get("nhom"),"Giáo dục");
  assert.equal(list.hash,"#chien-dich");
  assert.equal(discoveryMode(["tien"]),"all");
});
