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
