# Social Content Agent（LinkedIn + Threads）

一個**半自動**的社群內容 agent：把你的粗略想法整理成有觀點、顧問式、適合 LinkedIn 與 Threads 的內容，並在你確認後一鍵發佈。它跑在你自己的 Cloudflare Worker 上，接到 Claude 當自訂連接器後，**手機、網頁、桌面都能用，電腦關機也能發**。

> 設計原則：**人在迴路**。永遠不全自動發文——發佈工具只在你說「發佈」後才呼叫，送出前一定跳授權框讓你做最後人工確認。語氣走專業顧問式，刻意避免 AI 雞湯與空泛金句。

---

## 為什麼選這個（相對其他做法）

- **零額外訂閱、零 SaaS 月費**：潤稿在你既有的 Claude 訂閱對話裡完成；發佈直接走 LinkedIn / Threads **官方 API**（從你自己的 Cloudflare Worker，免費額度內）。不需要第三方排程工具的月費，也不需要另外申請、另外計費的 LLM API key。
- **整合在對話裡，不切換工具**：在同一個 Claude 對話完成「構思 → 潤稿 → 發佈」，agent 直接呼叫發文工具，不必跳到別的 App 或瀏覽器外掛、不必複製貼上。
- **手機也能用，電腦關機也能發**：它是**雲端連接器（remote MCP）**，不是瀏覽器外掛——手機、網頁、桌面版 Claude 都能用；外掛類方案多半只在桌面 Chrome。
- **你完全擁有**：token、內容、程式碼都在你自己的 Cloudflare，沒有第三方看得到；開源、可稽核、可改成你的語氣與流程，也能整包分享給別人自架。
- **人在迴路、不亂發**：每次發佈前都跳授權框讓你確認。
- **自動追蹤互動率**：發到 Threads 的文會自動留紀錄，一句話就能回拉觀看／讚／回覆／轉發、算出互動率並排序，看出哪種內容真正有效，而不是憑感覺發。

### 和「一堆 agent 幫你做事」的平台有什麼不同

這套刻意做到**剛好夠用**：需要判斷的地方（寫稿）交給 AI，規則固定的地方（發文）用一段穩定的程式，送出前由你把關。相對於那些主打「一群 agent 自動幫你搞定一切」的平台——它們常把簡單動作包成厚重的 agent 框架、按席次或動作計費、把你綁進它的生態，而且自動化越多、越難預期與除錯。這套反過來：**薄工具、低成本、你主導、可自帶可攜**。

## 什麼情況下「不該」用這套

如果你只想最快開始、不在意自架與第三方訂閱、也不需要手機發文，那像 **Buffer / Publer** 這類現成排程工具會更省事（註冊綁帳號即可，不用建開發者 app）——代價是月費、你的社群 token 由第三方持有、且發文外掛多半只在桌面瀏覽器。**先看清楚你要的是「最快上手」還是「整合、擁有權與零 SaaS 費」，再選工具。**

---

## 🚀 一鍵安裝（不需要寫程式、不用終端機）

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/woaixxyang/social-agent)

點按鈕後，Cloudflare 會在瀏覽器引導你：複製 repo 到你帳號、**自動建立 KV**、並**逐欄提示你填入憑證**（每欄都有說明告訴你去哪拿）。完全不碰終端機。

**完整步驟（含怎麼建那 3 個 app）請看 [GETTING-STARTED.md](./GETTING-STARTED.md)。** 流程總覽：

1. 照 GETTING-STARTED 建立 **GitHub / LinkedIn / Threads** 三個 app（唯一要手動的部分，平台規定）
2. 點上面的 **Deploy to Cloudflare** → 填入剛拿到的憑證 → 部署
3. 打開 `https://<你的worker>/setup?key=<你設的密碼>` → 對 LinkedIn、Threads 各點一次授權
4. 在 claude.ai 加自訂連接器，URL 填 `https://<你的worker>/mcp`

---

## 進階：用終端機安裝（開發者）

會用命令列、想自己掌控的人，可以改用腳本：

```bash
git clone <repo> && cd social-content-agent && ./setup.sh
```

`setup.sh` 會自動登入 Cloudflare、建 KV、寫 secrets、部署、開瀏覽器授權並偵測完成。

---

## 架構

```
Claude（手機／網頁／桌面）
   └─OAuth(GitHub 登入閘門)─▶  你的 Cloudflare Worker  ─你的 token─▶  LinkedIn / Threads API
                                  └ token 存在 Worker 的 KV（OAUTH_KV）
```

- `src/index.ts`：MCP server，提供 `publish_to_linkedin`、`publish_to_threads`，以及成效工具 `refresh_threads_insights`、`list_threads_performance`，用 `ALLOWED_GITHUB_LOGINS` 白名單把關。
- `src/setup-handler.ts`：一次性 OAuth 設定流程（`/setup/*`），把 token 存進 KV。
- `src/linkedin.ts` / `src/threads.ts`：各平台發文邏輯（`threads.ts` 另含成效回拉 `fetchThreadsInsights`）。
- `src/post-log.ts`：把發布與成效記進 KV（`postlog:threads:*`），是成效追蹤的儲存層。
- `prompts/system_prompt.md`：內容語氣與定位的權威定義（最核心的部分）。

## 追蹤成效（互動率）

發到 Threads 的貼文會自動記錄。想知道表現時，對 Claude 說「回拉 Threads 成效」「列出 Threads 貼文表現」即可：

- `refresh_threads_insights`：回拉觀看／讚／回覆／轉發／引用，算出**互動率 =（讚＋回覆＋轉發＋引用）÷ 觀看**，存回紀錄。
- `list_threads_performance`：依互動率（或觀看數、時間）排序列出，幫你歸納哪種內容有效。

兩個提醒：**只會記錄部署後才發的文**（舊文沒有紀錄）；**剛發的文成效可能還是 0**，Threads 要幾小時才有數據，隔天再回拉。需要 Threads token 具備 `threads_manage_insights` 權限（見 GETTING-STARTED）。

## 想同步到 Facebook 粉專？

不用另外接 Facebook API。到 **Threads App → 設定 → 開啟「同步分享到 Facebook」**，發 Threads 時會自動轉發到綁定的粉專，少維護一個 app。

## 維護重點

- 社群 token 約 60 天過期 → 重開 `https://<worker>/setup?key=...` 再授權一次。
- `src/linkedin.ts` 的 `LINKEDIN_VERSION` 每年會過期（`NONEXISTENT_VERSION`）→ 更新後重新部署。
- **從舊版升級上來**：成效功能新增了 `threads_manage_insights` 權限，部署新版後**要重跑一次 `/setup/threads` 重新授權**，否則 `refresh_threads_insights` 會回拉失敗。

所有 token / 密鑰都只存在你自己的 Cloudflare，不會進到這個 repo（見 `.gitignore`）。
