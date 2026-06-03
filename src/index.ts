import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { Hono } from "hono";
import { z } from "zod";
import { GitHubHandler } from "./github-handler";
import { SetupHandler } from "./setup-handler";
import { publishToLinkedIn } from "./linkedin";
import { publishToThreads, fetchThreadsInsights } from "./threads";
import { recordPost, listPosts, updatePostInsights } from "./post-log";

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
          // 記錄這次發布,供日後回拉成效(記錄失敗不影響發文結果回報)。
          try {
            await recordPost(this.env.OAUTH_KV, {
              id: r.id,
              platform: "threads",
              text,
              charCount: [...text].length,
              publishedAt: new Date().toISOString(),
            });
          } catch (logErr) {
            console.log(`記錄 Threads 發布失敗(不影響發文):${String(logErr)}`);
          }
          return { content: [{ type: "text", text: `已發佈到 Threads:${r.url}` }] };
        } catch (e: any) {
          return { content: [{ type: "text", text: String(e?.message ?? e) }], isError: true };
        }
      },
    );

    this.server.tool(
      "refresh_threads_insights",
      "回拉 Threads 已發布貼文的成效(觀看、讚、回覆、轉發、引用),計算互動率並存回紀錄。需要 token 具備 threads_manage_insights 權限;若大量回拉失敗,多半是權限不足,請重跑 /setup/threads 重新授權。",
      {
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("最多回拉幾篇,從最新開始(預設 25)"),
      },
      async ({ limit }) => {
        const token = await this.env.OAUTH_KV.get("threads:token");
        if (!token) {
          return {
            content: [{ type: "text", text: "尚未完成 Threads 設定,請先跑一次 /setup/threads。" }],
            isError: true,
          };
        }
        const posts = await listPosts(this.env.OAUTH_KV, "threads");
        if (posts.length === 0) {
          return {
            content: [{ type: "text", text: "目前沒有任何 Threads 發布紀錄,發幾篇之後再回拉成效。" }],
          };
        }
        const target = posts.slice(0, limit ?? 25);
        const lines: string[] = [];
        let ok = 0;
        let failed = 0;
        for (const p of target) {
          try {
            const ins = await fetchThreadsInsights(token, p.id);
            await updatePostInsights(this.env.OAUTH_KV, "threads", p.id, {
              ...ins,
              updatedAt: new Date().toISOString(),
            });
            ok++;
            lines.push(
              `• ${p.publishedAt.slice(0, 10)} | 觀看 ${ins.views} | 互動率 ${(ins.engagementRate * 100).toFixed(1)}% | ${p.text.slice(0, 24)}…`,
            );
          } catch (err: any) {
            failed++;
            lines.push(
              `• ${p.publishedAt.slice(0, 10)} | 回拉失敗:${String(err?.message ?? err).slice(0, 80)}`,
            );
          }
        }
        const head =
          `已回拉 ${ok} 篇成效${failed ? `(${failed} 篇失敗)` : ""}。\n` +
          (ok === 0 && failed > 0
            ? "全部失敗多半是 token 缺 threads_manage_insights 權限,請重跑 /setup/threads 重新授權。\n"
            : "");
        return { content: [{ type: "text", text: head + "\n" + lines.join("\n") }] };
      },
    );

    this.server.tool(
      "list_threads_performance",
      "列出已回拉成效的 Threads 貼文,預設依互動率排序,用來分析哪種內容表現較好。需先用 refresh_threads_insights 回拉數據。",
      {
        sortBy: z
          .enum(["engagement", "views", "recent"])
          .optional()
          .describe("排序:engagement(互動率,預設)、views(觀看數)、recent(最新)"),
      },
      async ({ sortBy }) => {
        const posts = (await listPosts(this.env.OAUTH_KV, "threads")).filter((p) => p.insights);
        if (posts.length === 0) {
          return {
            content: [
              {
                type: "text",
                text: "還沒有任何已回拉成效的貼文。請先用 refresh_threads_insights 回拉。",
              },
            ],
          };
        }
        const key = sortBy ?? "engagement";
        posts.sort((a, b) => {
          if (key === "views") return b.insights!.views - a.insights!.views;
          if (key === "recent") return b.publishedAt.localeCompare(a.publishedAt);
          return b.insights!.engagementRate - a.insights!.engagementRate;
        });
        const lines = posts.map((p) => {
          const i = p.insights!;
          return (
            `互動率 ${(i.engagementRate * 100).toFixed(1)}% | 觀看 ${i.views} | ` +
            `讚 ${i.likes} 回 ${i.replies} 轉 ${i.reposts} 引 ${i.quotes} | ` +
            `${p.charCount} 字 | ${p.publishedAt.slice(0, 10)}\n` +
            `  「${p.text.slice(0, 60)}${p.text.length > 60 ? "…" : ""}」`
          );
        });
        return {
          content: [
            {
              type: "text",
              text: `共 ${posts.length} 篇(依 ${key} 排序):\n\n` + lines.join("\n\n"),
            },
          ],
        };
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
