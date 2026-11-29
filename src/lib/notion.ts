/**
 * Notion をビルド時に叩くときの共通処理。
 *
 * ページ本文（ブロック）を1件ずつ取ると、用語集123ページ＝123回の往復になりビルドが長い。
 * かといって同時にたくさん投げると Notion に 429 を返され、`retry-after: 36` で36秒止められる。
 *
 * そこで **前回のビルドで取った本文をディスクに残しておき、Notion 側の `last_edited_time` が
 * 変わったページだけ取り直す**。毎時の自動ビルドはほとんどが「変更なし」なので、通信はほぼゼロになる。
 * キャッシュが無いとき（初回・GitHub Actions のキャッシュが切れたとき）だけ全件取りにいく。
 */
import fs from 'node:fs';
import path from 'node:path';
import { safeFetchJson } from './safeFetch';

export const NOTION_VERSION = '2022-06-28';

/** 同時実行数。Notion の目安は毎秒3件なので、ここを増やすと 429 で逆に遅くなる */
const CONCURRENCY = 3;

/** キャッシュの置き場所。.gitignore 済み。GitHub Actions では actions/cache で引き継ぐ */
const CACHE_DIR = '.notion-cache';
const CACHE_FILE = path.join(CACHE_DIR, 'blocks.json');

type CacheEntry = { edited: string; blocks: any[] };
type CacheFile = Record<string, CacheEntry>;

let cache: CacheFile | null = null;
let cacheDirty = false;

function loadCache(): CacheFile {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')) as CacheFile;
  } catch {
    cache = {};
  }
  return cache;
}

function saveCache() {
  if (!cacheDirty || !cache) return;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
    cacheDirty = false;
  } catch (e) {
    console.warn('[notion] 本文キャッシュを書けませんでした（ビルドは続けます）');
  }
}

/**
 * Notion に直接アップロードされた画像・ファイルのURLは**1時間で切れる署名つき**。
 * これをキャッシュに残すと、翌回以降のビルドで死んだURLをページに書いてしまう。
 * そういうページはキャッシュせず、毎回取り直す（サイトは毎時ビルドなのでURLは生きたまま）。
 */
function hasExpiringUrl(blocks: any[]): boolean {
  const s = JSON.stringify(blocks);
  return s.includes('"type":"file"') || s.includes('amazonaws.com');
}

export function notionAuthHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Notion-Version': NOTION_VERSION,
  };
}

/**
 * Notion のページ（データベースのクエリ結果）から、{ ページID: ブロックの配列 } を作る。
 * `last_edited_time` が前回と同じページは通信しない。取れなかったページは空配列になる。
 */
export async function fetchBlocksMap(
  pages: any[],
  apiKey: string,
  concurrency: number = CONCURRENCY
): Promise<Record<string, any[]>> {
  const store = loadCache();
  const out: Record<string, any[]> = {};
  const todo: any[] = [];

  for (const p of pages) {
    const id = typeof p === 'string' ? p : p?.id;
    if (!id) continue;
    const edited = typeof p === 'string' ? '' : p?.last_edited_time || '';
    const hit = store[id];
    // last_edited_time が取れないページは毎回取り直す（判定できないため）
    if (edited && hit && hit.edited === edited) {
      out[id] = hit.blocks;
    } else {
      todo.push({ id, edited });
    }
  }

  if (todo.length) {
    let next = 0;
    const worker = async () => {
      while (true) {
        const i = next++;
        if (i >= todo.length) return;
        const { id, edited } = todo[i];
        const data = await safeFetchJson<{ results?: any[] }>(
          `https://api.notion.com/v1/blocks/${id}/children?page_size=100`,
          { headers: notionAuthHeaders(apiKey) },
          { results: [] }
        );
        const blocks = data.results || [];
        out[id] = blocks;
        // 取得に失敗した（空の）ページと、期限つきURLを含むページはキャッシュしない
        if (edited && blocks.length && !hasExpiringUrl(blocks)) {
          store[id] = { edited, blocks };
          cacheDirty = true;
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.max(1, Math.min(concurrency, todo.length)) }, worker)
    );
    console.log(`[notion] 本文を取得: ${todo.length}件 / 全${pages.length}件（残りはキャッシュ）`);
  } else if (pages.length) {
    console.log(`[notion] 本文は全${pages.length}件ともキャッシュから（通信なし）`);
  }

  saveCache();
  return out;
}
