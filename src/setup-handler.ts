// 一次性設定流程:走 LinkedIn / Threads 的 OAuth,把 token 存進 OAUTH_KV。
// 因為跑在 Worker 的公開 https 網域上,正好滿足 Threads「redirect 只收 https」的要求。
// 用 ?key=<SETUP_KEY> 保護,避免他人觸發。
import { Hono } from "hono";

type Bindings = Env & {
  OAUTH_KV: KVNamespace;
  LINKEDIN_CLIENT_ID: string;
  LINKEDIN_CLIENT_SECRET: string;
  THREADS_APP_ID: string;
  THREADS_APP_SECRET: string;
  SETUP_KEY: string;
};

const app = new Hono<{ Bindings: Bindings }>();

function checkKey(c: { req: { query: (k: string) => string | undefined }; env: Bindings }) {
  const key = c.req.query("key");
  return Boolean(key) && key === c.env.SETUP_KEY;
}

function origin(url: string) {
  return new URL(url).origin;
}

// 入口頁:列出兩個平台的設定連結
app.get("/setup", (c) => {
  if (!checkKey(c)) return c.text("Unauthorized:請帶上正確的 ?key=", 401);
  const k = c.req.query("key")!;
  return c.html(
    `<h2>Social Content MCP 設定</h2>
     <p>點下面連結各做一次授權,完成後 token 會存進 KV:</p>
     <ul>
       <li><a href="/setup/linkedin?key=${k}">設定 LinkedIn</a></li>
       <li><a href="/setup/threads?key=${k}">設定 Threads</a></li>
     </ul>
     <p style="color:#666">想同步發到 Facebook 粉專?不需要在這裡設定——到 Threads App 開啟「同步分享到 Facebook」即可自動轉發。</p>`,
  );
});

// ---------- LinkedIn ----------
app.get("/setup/linkedin", (c) => {
  if (!checkKey(c)) return c.text("Unauthorized", 401);
  const redirectUri = `${origin(c.req.url)}/setup/linkedin/callback`;
  const auth = new URL("https://www.linkedin.com/oauth/v2/authorization");
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("client_id", c.env.LINKEDIN_CLIENT_ID);
  auth.searchParams.set("redirect_uri", redirectUri);
  auth.searchParams.set("scope", "openid profile w_member_social");
  auth.searchParams.set("state", c.env.SETUP_KEY);
  return c.redirect(auth.href);
});

app.get("/setup/linkedin/callback", async (c) => {
  if (c.req.query("state") !== c.env.SETUP_KEY) return c.text("Bad state", 400);
  const code = c.req.query("code");
  if (!code) return c.text("Missing code", 400);
  const redirectUri = `${origin(c.req.url)}/setup/linkedin/callback`;

  const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: c.env.LINKEDIN_CLIENT_ID,
      client_secret: c.env.LINKEDIN_CLIENT_SECRET,
    }),
  });
  if (!tokenRes.ok) return c.text(`Token 交換失敗:${await tokenRes.text()}`, 500);
  const token = (await tokenRes.json()) as { access_token: string };

  const userRes = await fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  if (!userRes.ok) return c.text(`取得 userinfo 失敗:${await userRes.text()}`, 500);
  const user = (await userRes.json()) as { sub: string; name?: string };

  await c.env.OAUTH_KV.put("linkedin:token", token.access_token);
  await c.env.OAUTH_KV.put("linkedin:author", `urn:li:person:${user.sub}`);

  return c.html(
    `<h2>LinkedIn 設定完成 ✅</h2><p>帳號:${user.name ?? user.sub}</p>
     <p>token 已存入 KV。約 60 天後過期,屆時重跑此流程即可。</p>`,
  );
});

// ---------- Threads ----------
app.get("/setup/threads", (c) => {
  if (!checkKey(c)) return c.text("Unauthorized", 401);
  const redirectUri = `${origin(c.req.url)}/setup/threads/callback`;
  const auth = new URL("https://threads.net/oauth/authorize");
  auth.searchParams.set("client_id", c.env.THREADS_APP_ID);
  auth.searchParams.set("redirect_uri", redirectUri);
  // threads_manage_insights:讀取貼文成效(觀看/讚/回覆/轉發/引用)所需,缺它回拉 insights 會 4xx。
  auth.searchParams.set("scope", "threads_basic,threads_content_publish,threads_manage_insights");
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("state", c.env.SETUP_KEY);
  return c.redirect(auth.href);
});

app.get("/setup/threads/callback", async (c) => {
  if (c.req.query("state") !== c.env.SETUP_KEY) return c.text("Bad state", 400);
  const rawCode = c.req.query("code");
  const code = rawCode?.replace(/#_$/, "");
  if (!code) return c.text("Missing code", 400);
  const redirectUri = `${origin(c.req.url)}/setup/threads/callback`;

  // short-lived token
  const shortRes = await fetch("https://graph.threads.net/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: c.env.THREADS_APP_ID,
      client_secret: c.env.THREADS_APP_SECRET,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    }),
  });
  if (!shortRes.ok) return c.text(`短期 token 失敗:${await shortRes.text()}`, 500);
  const short = (await shortRes.json()) as { access_token: string; user_id: string };

  // long-lived token(約 60 天)
  const longUrl = new URL("https://graph.threads.net/access_token");
  longUrl.searchParams.set("grant_type", "th_exchange_token");
  longUrl.searchParams.set("client_secret", c.env.THREADS_APP_SECRET);
  longUrl.searchParams.set("access_token", short.access_token);
  const longRes = await fetch(longUrl);
  if (!longRes.ok) return c.text(`長期 token 失敗:${await longRes.text()}`, 500);
  const long = (await longRes.json()) as { access_token: string };

  await c.env.OAUTH_KV.put("threads:token", long.access_token);
  await c.env.OAUTH_KV.put("threads:user", short.user_id);

  return c.html(
    `<h2>Threads 設定完成 ✅</h2>
     <p>token 已存入 KV。約 60 天後過期,屆時重跑此流程即可。</p>
     <p style="color:#666">想同步到 Facebook 粉專?到 Threads App → 設定 → 開啟「同步分享到 Facebook」,之後發 Threads 會自動轉發。</p>`,
  );
});

export { app as SetupHandler };
