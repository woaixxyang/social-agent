// LinkedIn 發文(Workers / fetch 版本)。
const POSTS_URL = "https://api.linkedin.com/rest/posts";
const LINKEDIN_VERSION = "202605"; // REST API 版本月份 YYYYMM,只支援約 12 個月,過期會回 NONEXISTENT_VERSION

export interface PublishResult {
  id: string;
  url: string;
}

export async function publishToLinkedIn(
  accessToken: string,
  authorUrn: string,
  text: string,
): Promise<PublishResult> {
  const body = {
    author: authorUrn,
    commentary: text,
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };

  const res = await fetch(POSTS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
      "LinkedIn-Version": LINKEDIN_VERSION,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`LinkedIn 發文失敗 (${res.status}): ${await res.text()}`);
  }

  const id = res.headers.get("x-restli-id") ?? "";
  const url = id
    ? `https://www.linkedin.com/feed/update/${id}/`
    : "https://www.linkedin.com/feed/";
  return { id, url };
}
