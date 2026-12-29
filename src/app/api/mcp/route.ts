import { createMcpHandler } from "@modelcontextprotocol/server";
import { answer, refuseRead } from "@/lib/api";
import { env } from "@/lib/env";
import { buildMcpServer } from "@/lib/mcp";

const handler = createMcpHandler(buildMcpServer, { onerror: (error) => console.warn("MCP:", error.message) });

async function serve(request: Request) {
  // Assistants send no Origin. A page on another site that does gets nothing.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(env().APP_URL).origin) return answer(403, { error: "Origin not allowed." });
  return (await refuseRead(request)) ?? handler.fetch(request);
}

export { serve as DELETE, serve as GET, serve as POST };
