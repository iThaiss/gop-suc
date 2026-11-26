import assert from "node:assert/strict";
import { test } from "node:test";
import { initialMapView, mapCampaigns, mapFrame, mapHeight, mapPoint, mapRegionId, mapView, mapWidth, regionForLocation, type MapCampaign } from "../lib/campaign-map.ts";

const campaign=(slug:string,location:string,status:MapCampaign["status"]="active"):MapCampaign=>({slug,location,status,title:slug,category:"Giáo dục"});

test("gom theo khu vực đã biết, không để lộ bản nháp và không bỏ mất nơi chưa có ghim",()=>{
  const result=mapCampaigns([campaign("a","Thành phố Huế"),campaign("b","HUẾ","closed"),campaign("draft","Huế","draft"),campaign("c","Đà Nẵng"),campaign("d","Cần Thơ"),campaign("e","Huế và Đà Nẵng")]);
  assert.deepEqual(result.groups.map(group=>[group.id,group.items.map(item=>item.slug)]),[["hue",["a","b"]],["da-nang",["c"]]]);
  assert.deepEqual(result.unmapped.map(item=>item.slug),["d","e"]);
  assert.equal(regionForLocation("TP. Đà Nẵng")?.id,"da-nang");
  assert.equal(mapRegionId("quang-nam"),"quang-nam");
  assert.equal(mapRegionId(["hue"]),undefined);
});

test("ghim nằm đúng trong khung miền Trung và thu phóng không vượt phạm vi",()=>{
  const north=mapPoint(107.59,16.47),south=mapPoint(108.47,15.57);
  assert.ok(north.x<south.x&&north.y<south.y);
  assert.deepEqual(mapFrame(initialMapView),{w:mapWidth,h:mapHeight,left:0,top:0});
  const edge=mapFrame(mapView(8,-100,1000));
  assert.equal(edge.left,0);
  assert.ok(Math.abs(edge.top+edge.h-mapHeight)<1e-9);
  assert.equal(edge.w,mapWidth/2.4);
  assert.deepEqual(mapView(.4,south.x,south.y),initialMapView);
});
