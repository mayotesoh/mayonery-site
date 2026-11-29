/**
 * Notion をビルド時に叩くときの共通処理。
 *
 * ページ本文（ブロック）を「ページを組み立てるとき」に1件ずつ取ると、
 * 用語集123ページ＝123回の往復になり、そのぶんビルドが長くなる。
 * getStaticPaths の中でまとめて、数本だけ同時に流して取っておき、props で渡す。
 */
import { safeFetchJson } from './safeFetch';

export const NOTION_VERSION = '2022-06-28';

/** Notion の 429（混雑）を避けるための同時実行数。増やしすぎると逆に遅くなる */
const DEFAULT_CONCURRENCY = 4;

export function notionAuthHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Notion-Version': NOTION_VERSION,
  };
}

/**
 * ページIDの配列から、{ ページID: ブロックの配列 } を作る。
 * 取れなかったページは空配列になる（ビルドは止めない）。
 */
export async function fetchBlocksMap(
  ids: string[],
  apiKey: string,
  concurrency: number = DEFAULT_CONCURRENCY
): Promise<Record<string, any[]>> {
  const out: Record<string, any[]> = {};
  let next = 0;

  async function worker() {
    while (true) {
      const i = next++;
      if (i >= ids.length) return;
      const id = ids[i];
      const data = await safeFetchJson<{ results?: any[] }>(
        `https://api.notion.com/v1/blocks/${id}/children?page_size=100`,
        { headers: notionAuthHeaders(apiKey) },
        { results: [] }
      );
      out[id] = data.results || [];
    }
  }

  const workers = Math.max(1, Math.min(concurrency, ids.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return out;
}
