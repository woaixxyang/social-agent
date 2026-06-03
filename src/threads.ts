// Threads 發文(兩步驟:建 container → publish)。
import type { PublishResult } from "./linkedin";

const GRAPH_BASE = "https://graph.threads.net/v1.0";

export async function publishToThreads(
  accessToken: string,
  userId: string,
  text: string,
): Promise<PublishResult> {
  // Step 1: 建立 container
  const createUrl = new URL(`${GRAPH_BASE}/${userId}/threads`);
  createUrl.searchParams.set("media_type", "TEXT");
  createUrl.searchParams.set("text", text);
  createUrl.searchParams.set("access_token", accessToken);

  const createRes = await fetch(createUrl, { method: "POST" });
  if (!createRes.ok) {
    throw new Error(
      `Threads 建立 container 失敗 (${createRes.status}): ${await createRes.text()}`,
    );
  }
  const { id: creationId } = (await createRes.json()) as { id: string };

  // Step 2: publish
  const publishUrl = new URL(`${GRAPH_BASE}/${userId}/threads_publish`);
  publishUrl.searchParams.set("creation_id", creationId);
  publishUrl.searchParams.set("access_token", accessToken);

  const publishRes = await fetch(publishUrl, { method: "POST" });
  if (!publishRes.ok) {
    throw new Error(
      `Threads publish 失敗 (${publishRes.status}): ${await publishRes.text()}`,
    );
  }
  const { id } = (await publishRes.json()) as { id: string };
  return { id, url: `https://www.threads.net/@me/post/${id}` };
}

// 單篇貼文的成效。lifetime period,每個 metric 回一個 value。
// 需要 token 具備 threads_manage_insights 權限,否則會回 4xx。
const INSIGHT_METRICS = ["views", "likes", "replies", "reposts", "quotes", "shares"] as const;

export interface ThreadsInsights {
  views: number;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
  shares: number;
  engagementRate: number; // (likes + replies + reposts + quotes) / views
}

export async function fetchThreadsInsights(
  accessToken: string,
  mediaId: string,
): Promise<ThreadsInsights> {
  const url = new URL(`${GRAPH_BASE}/${mediaId}/insights`);
  url.searchParams.set("metric", INSIGHT_METRICS.join(","));
  url.searchParams.set("access_token", accessToken);

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Threads insights 失敗 (${res.status}): ${await res.text()}`);
  }
  const body = (await res.json()) as {
    data?: { name: string; values?: { value?: number }[] }[];
  };

  // value 為 0 的 metric 有時不會回傳,一律以 0 補齊。
  const m: Record<string, number> = {};
  for (const metric of body.data ?? []) {
    m[metric.name] = metric.values?.[0]?.value ?? 0;
  }
  const views = m.views ?? 0;
  const interactions = (m.likes ?? 0) + (m.replies ?? 0) + (m.reposts ?? 0) + (m.quotes ?? 0);
  return {
    views,
    likes: m.likes ?? 0,
    replies: m.replies ?? 0,
    reposts: m.reposts ?? 0,
    quotes: m.quotes ?? 0,
    shares: m.shares ?? 0,
    engagementRate: views > 0 ? interactions / views : 0,
  };
}
