import {GivingAssistant} from "../../components/giving-assistant";
import {campaigns} from "../../lib/db";
import { MessagesSquare } from "lucide-react";
import { ChatAssistant } from "../../components/chat-assistant";
import { openRouterConfig } from "../../lib/openrouter-assist.server";

export const metadata={title:"Trợ lý Góp Sức"};
export const dynamic="force-dynamic";

export default async function AssistantPage() {
  return <section className="shell chat-page">
    <header className="panel member-head"><span className="member-icon"><MessagesSquare size={23} aria-hidden="true"/></span><div><h1>Trợ lý Góp Sức</h1></div></header>
    <ChatAssistant available={Boolean(openRouterConfig())}/>
    <details className="extra-help"><summary>Tìm bằng bộ lọc nâng cao</summary><GivingAssistant locations={[...new Set((await campaigns()).filter(c=>c.status==="active").map(c=>c.location))]} aiEnabled={Boolean(openRouterConfig())}/></details>
  </section>;
}
