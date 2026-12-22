import {test} from "node:test";
import assert from "node:assert/strict";
import {parseReceiptLink,receiptPath} from "../lib/receipt-access.ts";

const origin="https://gopsuc.example",code="b".repeat(32),token="a".repeat(64);
test("Liên kết phiếu chỉ nhận quyền từ phần sau dấu # trên đúng trang",()=>{
  const url=origin+receiptPath(code,token);
  assert.deepEqual(parseReceiptLink(url,origin),{code,token});
  assert.deepEqual(parseReceiptLink(origin+receiptPath(code)+"&k="+token,origin),{code,token:null});
  assert.equal(parseReceiptLink(url.replace("gopsuc.example","else.example"),origin),undefined);
  assert.equal(parseReceiptLink(url.replace("/tra-cuu","/khac"),origin),undefined);
  assert.equal(parseReceiptLink(url.replace("#","&ma="+code+"#"),origin),undefined);
  assert.equal(parseReceiptLink(url+"&invalid=1",origin)?.token,null);
});
