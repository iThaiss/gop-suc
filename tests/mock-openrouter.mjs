// Loaded only in the local HTTP test process; never transmits anything to OpenRouter.
const fallbackFetch=globalThis.fetch;
globalThis.fetch=async (url,init)=>{
  const href=url instanceof Request?url.url:String(url);
  if(href==="https://www.googleapis.com/oauth2/v3/certs")return Response.json({keys:[JSON.parse(process.env.TEST_PUBLIC_JWK)]});
  if(href!=="https://openrouter.ai/api/v1/chat/completions") {
    if(href.startsWith("https://openrouter.ai/")) throw Error("Unexpected OpenRouter endpoint");
    return fallbackFetch(url,init);
  }
  if(new Headers(init?.headers).get("authorization")!=="Bearer local-openrouter-mock-only") throw Error("Test credential only");
  const request=JSON.parse(init.body);
  if(request.messages.length!==2||request.provider.zdr!==true||request.provider.data_collection!=="deny") throw Error("Unexpected request scope");
  if(request.messages[1].content.includes("mô phỏng lỗi")) return new Response(null,{status:402});
  if(request.response_format.json_schema.name==="campaign_text")return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({text:"Nội dung mẫu"})}}]});
  const chatbot=request.response_format.json_schema.name==="gopsuc_chat_intent";
  if(chatbot&&!Array.isArray(JSON.parse(request.messages[1].content))) throw Error("Expected bounded user messages only");
  return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({...(chatbot?{intent:"match",answer:"Bạn có thể góp 5 bộ."}:{}),unclearSchedule:false,filters:{
    modes:["goods"],location:"Quảng Nam",day:"any",date:"",part:"any",role:"",items:[{topic:"learning",quantity:5,unit:"bộ"}],money:null,
  }})}}]});
};
