import {boundedText} from "../../../../lib/api-guards.server";
import {acceptTest,sandbox} from "../../../../lib/sepay.server";

export async function POST(request:Request){
  const config=sandbox();
  if(!config)return Response.json({success:false},{status:503});
  const raw=await boundedText(request,16384);
  const status=raw?await acceptTest(raw,request.headers,config):400;
  return Response.json({success:status===200},{status});
}
