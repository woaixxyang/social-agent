// 這些值用 `wrangler secret put` 設定（由 setup.sh 自動完成），不在 wrangler.jsonc，
// 因此 `wrangler types` 不會自動把它們加進 Env。在此宣告讓 TypeScript 型別檢查通過。
//
// wrangler 產生的型別中,全域 `Env` 與 `Cloudflare.Env` 各自 extends `__BaseEnv_Env`,
// 程式碼兩種都可能用到,所以兩邊都做宣告合併。
interface SocialContentSecrets {
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  COOKIE_ENCRYPTION_KEY: string;
  LINKEDIN_CLIENT_ID: string;
  LINKEDIN_CLIENT_SECRET: string;
  THREADS_APP_ID: string;
  THREADS_APP_SECRET: string;
  SETUP_KEY: string;
}

interface Env extends SocialContentSecrets {}

declare namespace Cloudflare {
  interface Env extends SocialContentSecrets {}
}
