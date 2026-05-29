import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { Hono } from "hono";
import { z } from "zod";
import { GitHubHandler } from "./github-handler";
import { SetupHandler } from "./setup-handler";
import { publishToLinkedIn } from "./linkedin";
import { publishToThreads } from "./threads";

// GitHub 登入後帶進來的身分資訊,存在 this.props
type Props = {
  login: string;
  name: string;
  email: string;
  accessToken: string;
};

export class MyMCP extends McpAgent<Env, Record<string, never>, Props> {
  server = new McpServer({
    name: "social-content-mcp",
    version: "0.1.0",
  });

  async init() {
    // 只允許白名單內的 GitHub 帳號使用發文工具(在 wrangler.jsonc 的 ALLOWED_GITHUB_LOGINS 設定)
    // 比對不分大小寫,避免拼法/大小寫差異誤擋。
    const login = (this.props?.login ?? "(no-login)").toLowerCase();
    const allowed = new Set(
      (this.env.ALLOWED_GITHUB_LOGINS ?? "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    );
    const isAllowed = allowed.has(login);
    // 診斷用:會出現在 wrangler tail
    console.log(
      `MCP init → login=${login} allowed=[${[...allowed].join("|")}] isAllowed=${isAllowed}`,
    );
    if (!isAllowed) {
      // 未授權帳號:不註冊任何工具
      return;
    }

    this.server.tool(
      "publish_to_linkedin",
      "把已經由使用者審核確認的貼文發佈到 LinkedIn 個人檔案。只有在使用者明確說要發佈後才呼叫。",
      { text: z.string().min(1).max(3000).describe("最終要發佈的貼文全文(使用者已確認的版本)") },
      async ({ text }) => {
        const token = await this.env.OAUTH_KV.get("linkedin:token");
        const author = await this.env.OAUTH_KV.get("linkedin:author");
        if (!token || !author) {
          return {
            content: [{ type: "text", text: "尚未完成 LinkedIn 設定,請先跑一次 /setup/linkedin。" }],
            isError: true,
          };
        }
        try {
          const r = await publishToLinkedIn(token, author, text);
          return { content: [{ type: "text", text: `已發佈到 LinkedIn:${r.url}` }] };
        } catch (e: any) {
          return { content: [{ type: "text", text: String(e?.message ?? e) }], isError: true };
        }
      },
    );

    this.server.tool(
      "publish_to_threads",
      "把已經由使用者審核確認的貼文發佈到 Threads。只有在使用者明確說要發佈後才呼叫。",
      { text: z.string().min(1).max(500).describe("最終要發佈的貼文全文,Threads 上限 500 字") },
      async ({ text }) => {
        const token = await this.env.OAUTH_KV.get("threads:token");
        const userId = await this.env.OAUTH_KV.get("threads:user");
        if (!token || !userId) {
          return {
            content: [{ type: "text", text: "尚未完成 Threads 設定,請先跑一次 /setup/threads。" }],
            isError: true,
          };
        }
        try {
          const r = await publishToThreads(token, userId, text);
          return { content: [{ type: "text", text: `已發佈到 Threads:${r.url}` }] };
        } catch (e: any) {
          return { content: [{ type: "text", text: String(e?.message ?? e) }], isError: true };
        }
      },
    );
  }
}

// defaultHandler 同時處理 GitHub 登入(/authorize、/callback)與一次性設定流程(/setup/*)
const rootApp = new Hono();
rootApp.route("/", SetupHandler);
rootApp.route("/", GitHubHandler as never);

export default new OAuthProvider({
  apiHandler: MyMCP.serve("/mcp") as never,
  apiRoute: "/mcp",
  authorizeEndpoint: "/authorize",
  clientRegistrationEndpoint: "/register",
  defaultHandler: rootApp as never,
  tokenEndpoint: "/token",
});
