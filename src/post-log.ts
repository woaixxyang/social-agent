// 發布紀錄與成效數據,存在 OAUTH_KV。
// key 格式:postlog:<platform>:<mediaId>,value 為 PostLogEntry 的 JSON。
// 為什麼用 KV 而非 DO SQLite:McpAgent 的 Durable Object 可能依連線 session 路由到不同
// instance,storage 會分散;KV 是全域共享,適合這種跨時間累積的發布紀錄。

const PREFIX = "postlog:";

export interface PostInsights {
  views: number;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
  shares: number;
  // 互動率 =(likes + replies + reposts + quotes)/ views,範圍 0~1。views 為 0 時記 0。
  engagementRate: number;
  updatedAt: string; // ISO,這筆成效的回拉時間
}

export interface PostLogEntry {
  id: string;
  platform: string; // 目前只有 "threads",欄位預留多平台擴充
  text: string;
  charCount: number;
  publishedAt: string; // ISO
  insights?: PostInsights;
}

function keyOf(platform: string, id: string) {
  return `${PREFIX}${platform}:${id}`;
}

// 記錄一筆新發布(發文成功後呼叫)。
export async function recordPost(kv: KVNamespace, entry: PostLogEntry): Promise<void> {
  await kv.put(keyOf(entry.platform, entry.id), JSON.stringify(entry));
}

// 列出某平台所有發布紀錄,依發布時間新到舊排序。
export async function listPosts(kv: KVNamespace, platform: string): Promise<PostLogEntry[]> {
  const prefix = `${PREFIX}${platform}:`;
  const entries: PostLogEntry[] = [];
  let cursor: string | undefined;
  do {
    const res = await kv.list({ prefix, cursor });
    for (const k of res.keys) {
      const raw = await kv.get(k.name);
      if (raw) entries.push(JSON.parse(raw) as PostLogEntry);
    }
    cursor = res.list_complete ? undefined : res.cursor;
  } while (cursor);
  entries.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return entries;
}

// 回填某篇的成效數據。找不到原紀錄就略過(不會憑空建一筆)。
export async function updatePostInsights(
  kv: KVNamespace,
  platform: string,
  id: string,
  insights: PostInsights,
): Promise<void> {
  const raw = await kv.get(keyOf(platform, id));
  if (!raw) return;
  const entry = JSON.parse(raw) as PostLogEntry;
  entry.insights = insights;
  await kv.put(keyOf(platform, id), JSON.stringify(entry));
}
