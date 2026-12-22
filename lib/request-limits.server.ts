import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { all, get } from "./db.ts";

export function requester(headers:Headers) {
  const forwarded=process.env.VERCEL==="1"?(headers.get("x-vercel-forwarded-for")||headers.get("x-forwarded-for"))
    :process.env.GOPSUC_TRUST_PROXY==="1"?headers.get("x-forwarded-for"):null;
  const ip=forwarded?.split(",").at(-1)?.trim();
  return ip&&isIP(ip)?ip:"local";
}

export async function takeRequestSlot(scope:string,identity:string,limit:number,windowMs:number,now=Date.now()) {
  const key=createHash("sha256").update(JSON.stringify([scope,identity])).digest("hex");
  await all("DELETE FROM limits WHERE until<=?",now);
  return Boolean(await get(`INSERT INTO limits(key,count,until) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN limits.until<=? THEN 1 ELSE limits.count+1 END,
      until=CASE WHEN limits.until<=? THEN excluded.until ELSE limits.until END
    WHERE limits.until<=? OR limits.count<? RETURNING count`,key,now+windowMs,now,now,now,limit));
}

export async function takeAiSlot(headers:Headers,now=Date.now()) {
  if(!await takeRequestSlot("assist-ai",requester(headers),4,60_000,now)) return false;
  const length=86_400_000,offset=25_200_000;
  const day=Math.floor((now+offset)/length);
  const key=createHash("sha256").update(`openrouter-usage-day:${day}`).digest("hex");
  return Boolean(await get(`INSERT INTO limits(key,count,until) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET count=limits.count+1 WHERE limits.count<25 RETURNING count`,key,(day+1)*length-offset));
}
