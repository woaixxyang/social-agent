# 開始使用：把發文 agent 變成你自己的

這份指南帶你從零到能用，**不需要寫程式**。流程是：**建 3 個開發者 app（手動，約 10 分鐘）→ 一鍵部署 → 在 Claude 接上連接器**。

部署有兩條路，二選一：
- **🟢 一鍵按鈕（推薦，不用終端機）**：點 README 的「Deploy to Cloudflare」按鈕，在瀏覽器填入憑證即可。
- **⚙️ 終端機腳本（開發者）**：`./setup.sh`，自動處理全部。

唯一無法自動化的，是下面「第一步」建立 3 個 app——因為發文 token 綁在你自己的 app+帳號上，平台規定必須本人到後台建、同意條款。

---

## 需要準備

- Node.js 18+（<https://nodejs.org>）
- 一個 **Cloudflare** 帳號（免費方案就夠）
- **GitHub**、**LinkedIn**、**Threads（= Instagram 帳號）** 各一個
- 一台能開瀏覽器的電腦（OAuth 授權需要你點「Allow」）

> 為什麼要自己建 app？因為發文用的 token 綁在「你自己的 app + 你自己的帳號」上，無法共用別人的（共用等於用別人身分發文，也違反平台規則）。這一步是唯一無法自動化的部分。

---

## 第一步：建立 3 個開發者 app

跑 `setup.sh` 時它會依序開啟下面頁面。你也可以先全部建好、把憑證記下來再跑。

### A) GitHub OAuth App —— 連接器的登入閘門

1. 開 <https://github.com/settings/developers> → **New OAuth App**
2. 填寫：
   - **Application name**：隨意，例如 `my-social-agent`
   - **Homepage URL**：先填 `https://example.com`（之後不重要）
   - **Authorization callback URL**：先填 `https://example.com/callback`
     （部署後 `setup.sh` 會給你真正的 `https://<worker>/callback`，再回來改這欄並儲存）
3. 建好後記下 **Client ID**，按 **Generate a new client secret** 取得 **Client Secret**
4. 準備好你的 **GitHub username**（會被加進白名單，只有你能用發文工具）

### B) LinkedIn App

1. 開 <https://www.linkedin.com/developers/apps/new> 建立 app（需綁定一個 LinkedIn 公司專頁，沒有就臨時建一個）
2. 進 app → **Products** 分頁，新增：
   - **Sign In with LinkedIn using OpenID Connect**
   - **Share on LinkedIn**
3. 進 **Auth** 分頁，記下 **Client ID** 與 **Primary Client Secret**
4. **Authorized redirect URLs** 先留著，部署後 `setup.sh` 會給你 `https://<worker>/setup/linkedin/callback` 再回填儲存

### C) Threads（Meta）App

1. 開 <https://developers.facebook.com/apps/> → **Create app**
2. 用途選含 **Threads** 的使用案例（Use case），建立後在左側找到 **Threads API / Threads 使用案例**
   - 在該 use case 的權限清單裡，確認勾選 **`threads_basic`**、**`threads_content_publish`**、**`threads_manage_insights`**（最後一個是回拉貼文成效用的，沒勾的話成效功能會授權失敗）
3. 取得 **App ID** 與 **App secret**（App secret 在 App settings → Basic）
4. **把自己加成測試者（重要，否則授權會報 `1349245`）**：
   - 在 app 的 **Threads → Roles / App roles** 把你自己的 Threads 帳號加為 **Threads Tester**
   - 用**電腦瀏覽器**開 [threads.net](https://www.threads.net) → **Settings → Account → Website permissions** → **接受（Accept）** 那筆邀請
   - ⚠️ 即使你是 app 管理員也要做這一步；邀請入口藏得很深，手機 App 常看不到，請用網頁版
5. **Redirect Callback URLs** 先留著，部署後 `setup.sh` 會給你 `https://<worker>/setup/threads/callback` 再回填儲存

---

## 第二步：部署（二選一）

### 🟢 方式 A：一鍵按鈕（推薦，不用終端機）

1. 先把這份專案推到你自己的 **public GitHub repo**，並把 README 裡按鈕網址的 `<YOUR_PUBLIC_GITHUB_REPO_URL>` 換成你的 repo 網址（按鈕規定 repo 要公開）。
2. 點 **Deploy to Cloudflare** 按鈕 → 用 Cloudflare 帳號登入。
3. Cloudflare 會自動建立 KV，並**逐欄提示你填入**第一步拿到的憑證（每欄都有說明）：
   - `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`
   - `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET`
   - `THREADS_APP_ID` / `THREADS_APP_SECRET`
   - `COOKIE_ENCRYPTION_KEY`（貼一段長亂數即可）
   - `SETUP_KEY`（自己設一組密碼，記下來，等下授權要用）
   - `ALLOWED_GITHUB_LOGINS`（填你的 GitHub 帳號）
4. 完成部署，記下你的 Worker 網址（像 `https://social-content-mcp.<你的子網域>.workers.dev`）。

### ⚙️ 方式 B：終端機腳本（開發者）

```bash
./setup.sh
```

自動：登入 Cloudflare → 收集憑證 → 產金鑰 → 建 KV → 寫 secrets → 部署 → 開設定頁授權並**自動偵測 token 寫入完成**。

---

## 第三步：回填 callback/redirect 網址

部署拿到 Worker 網址後（方式 B 的腳本會直接印出來），回到三個 app 後台把對應網址填好並**儲存**：

| App 後台 | 要填的網址 |
|---|---|
| GitHub OAuth App → Authorization callback URL | `https://<worker>/callback` |
| LinkedIn → Auth → Authorized redirect URLs | `https://<worker>/setup/linkedin/callback` |
| Threads → Redirect Callback URLs | `https://<worker>/setup/threads/callback` |

> 沒填或填錯，下一步授權會出現 `redirect_uri does not match`。

## 第四步：授權各平台

打開 `https://<worker>/setup?key=<你設的 SETUP_KEY>`，對 **LinkedIn**、**Threads** 各點一次連結並按 **Allow**。看到「設定完成 ✅」就代表 token 已存好。Threads 授權頁會請求發文與**成效（insights）**權限，一併允許即可。
（方式 B 的腳本會自動開這頁並偵測完成。）

---

## 第五步：在 Claude 接上連接器

到 **claude.ai → Settings → Connectors → Add custom connector**：

- **Remote MCP server URL**：`https://<你的 worker>/mcp`
- **Transport**：Streamable HTTP
- 儲存 → 點連接 → 用你的 GitHub 帳號登入授權

手機版 Claude App 登入同一帳號後會自動同步。

---

## 使用方式

1. 把 `prompts/system_prompt.md` 當系統提示（或設成 Project 指示），用 `templates/content_brief.md` 丟想法。
2. Claude 產出 LinkedIn 中／英、Threads 草稿。
3. 你改到滿意，說「把這篇發到 LinkedIn」。
4. Claude 呼叫 `publish_to_linkedin` / `publish_to_threads` → **跳工具授權框（人工最後閘門）** → 你按允許 → 送出。

### 追蹤 Threads 成效

發到 Threads 的文會自動記錄。隔幾小時（讓數據累積）後，對 Claude 說：

- 「回拉 Threads 成效」→ 觸發 `refresh_threads_insights`，抓觀看／讚／回覆／轉發、算互動率。
- 「列出 Threads 貼文表現」→ 觸發 `list_threads_performance`，依互動率排序，看哪種內容有效。

> 只會記錄部署後才發的文；剛發的文成效多半是 0，隔天再回拉。

### 想同步到 Facebook 粉專？

不需要在這套裡另外設定 Facebook。到 **Threads App → 設定 → 開啟「同步分享到 Facebook」**，之後你發的 Threads 會自動轉發到綁定的 FB 粉專，更省事也少維護一個 app。

---

## 維護

- **社群 token 約 60 天過期**：重開 `setup.sh` 結尾印出的 `https://<worker>/setup?key=...` 連結，對各平台再授權一次即可（token 會覆寫進 KV）。
- **LinkedIn API 版本每年會過期**：`src/linkedin.ts` 的 `LINKEDIN_VERSION`（格式 `YYYYMM`）只支援約 12 個月，過期會回 `NONEXISTENT_VERSION`。更新成當前月份後 `npx wrangler deploy`。
- **改了程式碼**：`npx wrangler deploy` 重新部署才生效。
- **從沒有成效功能的舊版升級**：新增了 `threads_manage_insights` 權限，部署後**要重跑一次 `/setup/threads` 重新授權**，`refresh_threads_insights` 才不會回拉失敗。

---

## 疑難排解

| 症狀 | 多半原因 |
|---|---|
| 連接器看不到工具 | GitHub 帳號沒進 `ALLOWED_GITHUB_LOGINS`，或登入的不是那個帳號 |
| `/setup` 顯示 Unauthorized | 網址的 `?key=` 跟 `SETUP_KEY` 不一致 |
| 授權後發文說「尚未完成設定」 | KV 沒 token，重開設定頁授權；用 `npx wrangler kv key list --namespace-id=<id> --remote` 檢查（**務必加 `--remote`**） |
| `redirect_uri does not match` | 後台沒填、或填錯 callback/redirect 網址 |
| Threads `error_code 1349245` | 沒接受 Threads Tester 邀請（見第一步 C-4） |
| 發文 LinkedIn 回 `NONEXISTENT_VERSION` | API 版本過期，更新 `src/linkedin.ts` 的 `LINKEDIN_VERSION` 再部署 |
| 回拉成效 `refresh_threads_insights` 失敗 | Threads token 缺 `threads_manage_insights`：重跑 `/setup/threads` 重新授權；或 app 的 Threads use case 沒勾這個權限 |

即時 log：`npx wrangler tail`
