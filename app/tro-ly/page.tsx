import { Sparkles } from "lucide-react";
import { ChatAssistant } from "../../components/chat-assistant";
import { openRouterConfig } from "../../lib/openrouter-assist.server";

export const metadata={title:"Trợ lý AI · Góp Sức"};
export const dynamic="force-dynamic";

export default async function AssistantPage() {
  return <section className="shell chat-page">
    <header className="panel member-head"><span className="member-icon"><Sparkles size={23} aria-hidden="true"/></span><div><h1>Trợ lý AI Góp Sức</h1></div></header>
    <ChatAssistant available={Boolean(openRouterConfig())}/>
  </section>;
}
