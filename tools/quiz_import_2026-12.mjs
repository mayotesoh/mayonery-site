/**
 * 手相DB（クロード広場/手相DB）から作ったクイズ案をクイズDBへ登録する。
 *   node tools/quiz_import_2026-12.mjs <案.json>           … ドライラン（書き込まない）
 *   node tools/quiz_import_2026-12.mjs <案.json> --apply   … 登録する
 * 案.json は [{問題文, 選択肢1-4, 正解の番号, 解説, カテゴリー, ...}]。
 * 「元の語」「根拠」など、クイズDBに無い項目は送らない（公開しない）。
 * 既存と同じ問題文はスキップする。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
(function loadEnv() {
  try {
    const txt = readFileSync(join(ROOT, '.env'), 'utf8');
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
})();

const TOKEN = process.env.NOTION_API_KEY || process.env.NOTION_API_KEY2;
const DB_ID = process.env.NOTION_QUIZ_ID || '347a43543ec2805f82f2cbb58642599e';
const CATS = ['丘（マウント）', '線（ライン）', '記号・マーク', '手の形・指', '流年・基本'];
const file = process.argv[2];
const APPLY = process.argv.includes('--apply');
if (!TOKEN) { console.error('NOTION_API_KEY(2) が .env にありません'); process.exit(1); }
if (!file) { console.error('案.json を指定してください'); process.exit(1); }

async function api(path, method, body) {
  const res = await fetch('https://api.notion.com/v1' + path, {
    method, headers: { Authorization: 'Bearer ' + TOKEN, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(res.status + ' ' + JSON.stringify(j));
  return j;
}
const rt = (s) => [{ type: 'text', text: { content: String(s).slice(0, 1900) } }];

const items = JSON.parse(readFileSync(file, 'utf8'));
const errors = [];
items.forEach((q, i) => {
  for (const k of ['問題文', '選択肢1', '選択肢2', '選択肢3', '選択肢4', '解説']) if (!String(q[k] || '').trim()) errors.push(`${i + 1}: ${k} が空`);
  if (!['1', '2', '3', '4'].includes(String(q['正解の番号']))) errors.push(`${i + 1}: 正解の番号が不正`);
  if (!CATS.includes(q['カテゴリー'])) errors.push(`${i + 1}: カテゴリーが不正 (${q['カテゴリー']})`);
});
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

// 既存の問題文
const existing = new Set();
let cursor;
do {
  const body = { page_size: 100 };
  if (cursor) body.start_cursor = cursor;
  const r = await api(`/databases/${DB_ID}/query`, 'POST', body);
  for (const p of r.results) existing.add((p.properties['問題文']?.title || []).map((t) => t.plain_text).join(''));
  cursor = r.has_more ? r.next_cursor : null;
} while (cursor);

let added = 0, skipped = 0;
for (const q of items) {
  if (existing.has(q['問題文'])) { skipped++; continue; }
  if (APPLY) {
    await api('/pages', 'POST', {
      parent: { database_id: DB_ID },
      properties: {
        '問題文': { title: rt(q['問題文']) },
        '選択肢1': { rich_text: rt(q['選択肢1']) },
        '選択肢2': { rich_text: rt(q['選択肢2']) },
        '選択肢3': { rich_text: rt(q['選択肢3']) },
        '選択肢4': { rich_text: rt(q['選択肢4']) },
        '正解の番号': { rich_text: rt(String(q['正解の番号'])) },
        '解説': { rich_text: rt(q['解説']) },
        'カテゴリー': { select: { name: q['カテゴリー'] } },
      },
    });
  }
  existing.add(q['問題文']);
  added++;
}
console.log(`${APPLY ? '登録' : 'ドライラン'}: 追加${added} / 既存と同じでスキップ${skipped} / 既存${existing.size - added}件`);
if (!APPLY) console.log('書き込むときは --apply を付ける');
