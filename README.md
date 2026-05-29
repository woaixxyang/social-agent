# Social Content Agent（LinkedIn + Threads）

一個**半自動**的社群內容 agent：幫你把粗略想法，整理成有觀點、顧問式、適合 LinkedIn 與 Threads 的內容，並在你確認後一鍵發佈。部署成你自己的 Cloudflare Worker，接上 Claude 當自訂連接器後，**手機、網頁、桌面都能用，電腦關機也能發**。

> 設計原則：**人在迴路**。永遠不全自動發文——發佈工具只在你明確說「發佈」後才呼叫，且送出前一定跳授權框讓你做最後人工確認。內容語氣走專業顧問式，刻意避免 AI 雞湯、空泛金句與過度包裝。

## 快速開始

```bash
git clone <this-repo>
cd social-content-agent
./setup.sh
```

完整步驟（含如何建立 GitHub / LinkedIn / Threads app）見 **[GETTING-STARTED.md](./GETTING-STARTED.md)**。

`setup.sh` 會自動：登入 Cloudflare、建 KV、寫入機密、部署 Worker、開好各後台頁面、開設定頁授權並自動偵測完成。你只需要建 app、貼回憑證、點幾次「Allow」。

## 架構

```
Claude（手機／網頁／桌面）
   └─OAuth(GitHub 登入閘門)─▶  你的 Cloudflare Worker  ─你的 token─▶  LinkedIn / Threads API
                                  └ token 存在 Worker 的 KV（OAUTH_KV）
```

- `src/index.ts`：MCP server，提供 `publish_to_linkedin`、`publish_to_threads` 兩個工具，並用 `ALLOWED_GITHUB_LOGINS` 白名單把關。
- `src/setup-handler.ts`：一次性 OAuth 設定流程（`/setup/*`），把 token 存進 KV。
- `src/linkedin.ts` / `src/threads.ts`：各平台發文邏輯。
- `prompts/system_prompt.md`：內容語氣與定位的權威定義（最核心的部分）。
- `templates/content_brief.md`：丟想法用的範本。

## 想同步到 Facebook 粉專？

不用另外接 Facebook API。到 **Threads App → 設定 → 開啟「同步分享到 Facebook」**，發 Threads 時會自動轉發到綁定的粉專——少維護一個 app。

## 維護重點

- 社群 token 約 60 天過期 → 重開設定連結再授權一次。
- `src/linkedin.ts` 的 `LINKEDIN_VERSION` 每年會過期（`NONEXISTENT_VERSION`）→ 更新後 `npx wrangler deploy`。

授權碼、token 等機密都只存在你自己的 Cloudflare，不會進到這個 repo（見 `.gitignore`）。
