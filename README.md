# Social Content Agent（LinkedIn + Threads）

一個**半自動**的社群內容 agent：把你的粗略想法整理成有觀點、顧問式、適合 LinkedIn 與 Threads 的內容，並在你確認後一鍵發佈。它跑在你自己的 Cloudflare Worker 上，接到 Claude 當自訂連接器後，**手機、網頁、桌面都能用，電腦關機也能發**。

> 設計原則：**人在迴路**。永遠不全自動發文——發佈工具只在你說「發佈」後才呼叫，送出前一定跳授權框讓你做最後人工確認。語氣走專業顧問式，刻意避免 AI 雞湯與空泛金句。

---

## 🚀 一鍵安裝（不需要寫程式、不用終端機）

> ⚠️ 按鈕需要這個 repo 是 **public GitHub repo**。請先把這份專案推到你自己的公開 GitHub repo，再把下面網址換成你的 repo 網址。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=<YOUR_PUBLIC_GITHUB_REPO_URL>)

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

- `src/index.ts`：MCP server，提供 `publish_to_linkedin`、`publish_to_threads`，用 `ALLOWED_GITHUB_LOGINS` 白名單把關。
- `src/setup-handler.ts`：一次性 OAuth 設定流程（`/setup/*`），把 token 存進 KV。
- `src/linkedin.ts` / `src/threads.ts`：各平台發文邏輯。
- `prompts/system_prompt.md`：內容語氣與定位的權威定義（最核心的部分）。

## 想同步到 Facebook 粉專？

不用另外接 Facebook API。到 **Threads App → 設定 → 開啟「同步分享到 Facebook」**，發 Threads 時會自動轉發到綁定的粉專，少維護一個 app。

## 維護重點

- 社群 token 約 60 天過期 → 重開 `https://<worker>/setup?key=...` 再授權一次。
- `src/linkedin.ts` 的 `LINKEDIN_VERSION` 每年會過期（`NONEXISTENT_VERSION`）→ 更新後重新部署。

所有 token / 密鑰都只存在你自己的 Cloudflare，不會進到這個 repo（見 `.gitignore`）。
