import { Lookup } from "../../components/client";

export const metadata={title:"Tra cứu khoản góp"};
export default async function LookupPage({searchParams}: {searchParams:Promise<{ma?:string}>}) {
  const {ma}=await searchParams;
  return <section className="shell narrow"><h1>Tra phiếu</h1><Lookup initialCode={typeof ma==="string" && /^[a-fA-F0-9]{32}$/.test(ma)?ma.toLowerCase():""}/></section>;
}
