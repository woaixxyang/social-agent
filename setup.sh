#!/usr/bin/env bash
# =============================================================================
#  Social Content MCP — 一鍵設定精靈
#  能自動的全自動：建 KV、寫 secrets、部署、開瀏覽器、輪詢 token 完成。
#  唯一需要你動手的：在自動開好的後台頁面建立 app、把 client id/secret 貼回來。
#
#  跑法：  ./setup.sh
#  詳細的「建 app」步驟見 GETTING-STARTED.md
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")"

# ---- 小工具 -----------------------------------------------------------------
bold() { printf '\033[1m%s\033[0m\n' "$1"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }
die()  { printf '\033[31m✘ %s\033[0m\n' "$1"; exit 1; }
hr()   { printf '\n────────────────────────────────────────────────────────\n'; }

open_url() {
  # 自動開瀏覽器（macOS / Linux / WSL）；開不了就印出網址讓使用者自己點
  if command -v open >/dev/null 2>&1; then open "$1" >/dev/null 2>&1 && return; fi
  if command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1 && return; fi
  if command -v wslview >/dev/null 2>&1; then wslview "$1" >/dev/null 2>&1 && return; fi
  warn "無法自動開啟瀏覽器，請手動打開：$1"
}

ask()    { local p="$1" v; read -rp "    $p" v; printf '%s' "$v"; }
ask_secret() { local p="$1" v; read -rsp "    $p" v; echo >&2; printf '%s' "$v"; }
pause()  { read -rp "    ↳ 完成後按 Enter 繼續…" _; }

# 跨平台 sed -i
if sed --version >/dev/null 2>&1; then SED_I=(-i); else SED_I=(-i ''); fi
sed_inplace() { sed "${SED_I[@]}" "$@"; }

WR() { npx --yes wrangler "$@"; }   # 統一用 npx 跑 wrangler

# =============================================================================
bold "Social Content MCP 設定精靈"
echo "這支腳本會帶你把發文 agent 部署到自己的 Cloudflare，全程約 10–15 分鐘。"
echo "建議先把 GETTING-STARTED.md 開著對照。"
hr

# ---- 0. 前置檢查 ------------------------------------------------------------
bold "0/8  環境檢查"
command -v node >/dev/null 2>&1 || die "找不到 Node.js，請先安裝 Node 18+（https://nodejs.org）"
ok "Node $(node -v)"
[ -d node_modules ] || { echo "    安裝相依套件中…"; npm install >/dev/null 2>&1 || die "npm install 失敗"; }
ok "相依套件就緒"

# ---- 1. Cloudflare 登入 -----------------------------------------------------
hr; bold "1/8  Cloudflare 登入"
if WR whoami >/dev/null 2>&1; then
  ok "已登入 Cloudflare"
else
  echo "    將開啟瀏覽器登入 Cloudflare（免費帳號即可）…"
  WR login || die "Cloudflare 登入失敗"
  ok "Cloudflare 登入完成"
fi

# ---- 2. 建立三個 app（開瀏覽器，貼回 client id/secret）----------------------
hr; bold "2/8  建立開發者 app（照 GETTING-STARTED.md 操作，貼回憑證）"

echo; echo "  ▸ GitHub OAuth App（連接器登入用）"
open_url "https://github.com/settings/developers"
echo "    Homepage 先隨意填、Callback 之後腳本會給你正確網址再回填即可。"
GH_USER=$(ask "你的 GitHub 帳號 (username)：")
GH_ID=$(ask "GitHub OAuth Client ID：")
GH_SECRET=$(ask_secret "GitHub OAuth Client Secret：")

echo; echo "  ▸ LinkedIn App"
open_url "https://www.linkedin.com/developers/apps/new"
echo "    產品需加：Sign In with LinkedIn using OpenID Connect + Share on LinkedIn。"
LI_ID=$(ask "LinkedIn Client ID：")
LI_SECRET=$(ask_secret "LinkedIn Client Secret：")

echo; echo "  ▸ Threads（Meta）App"
open_url "https://developers.facebook.com/apps/"
echo "    建立 app → 加入 Threads 使用案例 → 取得 App ID / Secret。"
echo "    記得把自己加成 Threads Tester 並到 threads.net 接受邀請（見 GETTING-STARTED.md）。"
TH_ID=$(ask "Threads App ID：")
TH_SECRET=$(ask_secret "Threads App Secret：")

for v in GH_USER GH_ID GH_SECRET LI_ID LI_SECRET TH_ID TH_SECRET; do
  [ -n "${!v}" ] || die "$v 不能空白，請重跑。"
done
ok "三個 app 憑證已收集"

# ---- 3. 產生隨機金鑰 --------------------------------------------------------
hr; bold "3/8  產生隨機金鑰"
COOKIE=$(openssl rand -hex 32)
SETUP_KEY=$(openssl rand -hex 24)
ok "COOKIE_ENCRYPTION_KEY、SETUP_KEY 已產生"

# ---- 4. 建立 KV namespace ---------------------------------------------------
hr; bold "4/8  建立 KV namespace"
KV_OUT=$(WR kv namespace create OAUTH_KV 2>&1 || true)
KV_ID=$(printf '%s' "$KV_OUT" | grep -oE '[0-9a-f]{32}' | head -1 || true)
if [ -z "$KV_ID" ]; then
  warn "沒自動抓到新 KV id（可能已建過）。"
  KV_ID=$(ask "請貼上現有 OAUTH_KV 的 namespace id（32 碼）：")
fi
[ -n "$KV_ID" ] || die "缺少 KV id。"
sed_inplace "s|\"id\": \"[^\"]*\"|\"id\": \"$KV_ID\"|" wrangler.jsonc
ok "KV id 已寫入 wrangler.jsonc：$KV_ID"

# ---- 5. 設定白名單 + 寫入 secrets ------------------------------------------
hr; bold "5/8  寫入設定與機密"
sed_inplace "s|\"ALLOWED_GITHUB_LOGINS\": \"[^\"]*\"|\"ALLOWED_GITHUB_LOGINS\": \"$GH_USER\"|" wrangler.jsonc
ok "白名單 ALLOWED_GITHUB_LOGINS = $GH_USER"

put() { printf '%s' "$2" | WR secret put "$1" >/dev/null 2>&1 && ok "secret $1"; }
put GITHUB_CLIENT_ID      "$GH_ID"
put GITHUB_CLIENT_SECRET  "$GH_SECRET"
put COOKIE_ENCRYPTION_KEY "$COOKIE"
put LINKEDIN_CLIENT_ID    "$LI_ID"
put LINKEDIN_CLIENT_SECRET "$LI_SECRET"
put THREADS_APP_ID        "$TH_ID"
put THREADS_APP_SECRET    "$TH_SECRET"
put SETUP_KEY             "$SETUP_KEY"

# ---- 6. 部署，取得 Worker 網址 ---------------------------------------------
hr; bold "6/8  部署 Worker"
DEPLOY_OUT=$(WR deploy 2>&1 | tee /dev/tty)
WORKER_URL=$(printf '%s' "$DEPLOY_OUT" | grep -oE 'https://[a-zA-Z0-9._-]+\.workers\.dev' | head -1 || true)
[ -n "$WORKER_URL" ] || WORKER_URL=$(ask "沒抓到 Worker 網址，請從上面輸出貼上（https://...workers.dev）：")
[ -n "$WORKER_URL" ] || die "缺少 Worker 網址。"
ok "Worker 已部署：$WORKER_URL"

# ---- 7. 回填各後台的 redirect / callback（開好頁面讓你貼）-------------------
hr; bold "7/8  把這些網址貼回各後台（已自動開啟對應頁面）"
echo
echo "  ▸ GitHub OAuth App → Authorization callback URL："
echo "      $WORKER_URL/callback"
open_url "https://github.com/settings/developers"
echo "  ▸ LinkedIn → Auth → Authorized redirect URLs："
echo "      $WORKER_URL/setup/linkedin/callback"
open_url "https://www.linkedin.com/developers/apps"
echo "  ▸ Threads → Threads 使用案例 → Redirect Callback URLs："
echo "      $WORKER_URL/setup/threads/callback"
open_url "https://developers.facebook.com/apps/"
echo
warn "三個都貼好並『儲存』後再繼續，否則授權會失敗。"
pause

# ---- 8. 授權各平台（開瀏覽器點 Allow，腳本自動等 token）---------------------
hr; bold "8/8  授權 LinkedIn 與 Threads"
SETUP_URL="$WORKER_URL/setup?key=$SETUP_KEY"
echo "    即將開啟設定頁，請分別點 LinkedIn、Threads 各授權一次（按 Allow）。"
open_url "$SETUP_URL"
echo "    設定頁：$SETUP_URL"
echo
echo "    等待 token 寫入中（最多 8 分鐘，完成會自動往下）…"

kv_get() { WR kv key get --namespace-id="$KV_ID" "$1" --remote 2>/dev/null; }
has_kv() { local v; v=$(kv_get "$1"); [ -n "$v" ] && [ "$v" != "Value not found" ]; }

deadline=$(( $(date +%s) + 480 ))
li_done=0; th_done=0
while [ "$(date +%s)" -lt "$deadline" ]; do
  if [ $li_done -eq 0 ] && has_kv "linkedin:token"; then li_done=1; ok "LinkedIn 授權完成"; fi
  if [ $th_done -eq 0 ] && has_kv "threads:token";  then th_done=1; ok "Threads 授權完成"; fi
  [ $li_done -eq 1 ] && [ $th_done -eq 1 ] && break
  sleep 6
done
[ $li_done -eq 1 ] || warn "尚未偵測到 LinkedIn token（可稍後重開設定頁授權）。"
[ $th_done -eq 1 ] || warn "尚未偵測到 Threads token（常見原因：沒接受 Threads Tester 邀請，見 GETTING-STARTED.md）。"

# ---- 完成 -------------------------------------------------------------------
hr; bold "✅ 設定完成！"
cat <<EOF

  在 claude.ai 接上連接器：
    Settings → Connectors → Add custom connector
    Remote MCP server URL：  $WORKER_URL/mcp
    Transport：Streamable HTTP
    儲存後點連接 → 用你的 GitHub 帳號登入授權即可。

  請妥善保存（重新授權 token 時要用）：
    設定連結： $SETUP_URL

  小提醒：
    • 社群 token 約 60 天過期，屆時重開上面的設定連結再各授權一次。
    • 想同步發到 Facebook 粉專：到 Threads App 開啟「同步分享到 Facebook」。
    • 改了程式碼要重新部署： npx wrangler deploy

EOF
