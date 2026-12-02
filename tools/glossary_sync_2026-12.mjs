// 手相DB（ローカル）を正として、Notionの用語集DBを同期する。
//   node tools/glossary_sync_2026-12.mjs                  ← ドライラン（差分を出すだけ）
//   node tools/glossary_sync_2026-12.mjs --preview 健康線  ← その語の公開される本文を表示（書き込みなし）
//   node tools/glossary_sync_2026-12.mjs --apply          ← 実際に書き込む
//
// 2026-09 版からの変更（2026-12-03）
//   ・原典の新しい形式 `OC@日付`（LINEオープンチャット）と `本人談@日付` を含む行を落とす
//   ・動画IDの付かない時刻だけの出典（`@00:49:37` など）を含む行を落とす（2026-09 版は素通りしていた）
//   ・内部向けの注意書き（分析ファイル名・確度・公開範囲・録画/字幕の話・本人に聞く候補など）の行を落とす
//   ・最後の関門（LEAK）にも同じ型を足す
//   ・更新時に古い本文ブロックを100件より多くても全部消す（2026-09 版は先頭100件だけだった）
//
// 正本: C:/Users/mayonery/クロード広場/手相DB/terms/*.md
//
// **載せる条件は `公開範囲: 公開可` だけ。**
//   ・`講座限定` … 測り方・判定基準・作図手順・目盛りの数値 → 出さない
//   ・`内部のみ` … 配慮が要る話 → 出さない
//   ・`サイト掲載` は「すでにサイトにあるか」の記録であって、載せるかの判断ではない（README:72）
//
// Notion側にあってローカルに無いページは、消さずに `公開ステータス = 下書き` にして隠す。
// （用語名のゆれで重複しているページが多いため。例：マスカケ / マスカケ線 / ますかけ線）
import { readFileSync, readdirSync } from 'node:fs';

(function loadEnv() {
  const txt = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
})();

const TOKEN = process.env.NOTION_API_KEY || process.env.NOTION_API_KEY2;
const DB = '344a43543ec2805e9409e969a3f3f651';
const APPLY = process.argv.includes('--apply');
const TERMS = 'C:/Users/mayonery/クロード広場/手相DB/terms';

// 429（回数制限）と一時的な5xxは、待ってやり直す（2026-12-03：途中で止まると本文が空のページが残るため）
const api = async (path, method, body, tries = 0) => {
  const res = await fetch('https://api.notion.com/v1' + path, {
    method: method || 'GET',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if ((res.status === 429 || res.status >= 500) && tries < 8) {
    const wait = (Number(res.headers.get('retry-after')) || 1) * 1000 * (tries + 1);
    await new Promise((r) => setTimeout(r, wait));
    return api(path, method, body, tries + 1);
  }
  if (!res.ok) throw new Error(res.status + ' ' + JSON.stringify(j).slice(0, 300));
  return j;
};

// ---------- ローカルの用語を読む ----------
function parseTerm(file) {
  const s = readFileSync(TERMS + '/' + file, 'utf8').replace(/\r\n/g, '\n');
  if (!s.startsWith('---')) return null;
  const [, fm, body] = s.split(/^---$/m, 3);
  // 値が空の行で `\s*` を使うと改行を食べて次の行を拾う恐れがある。必ず `[ \t]*` にすること
  const g = (k) => (fm.match(new RegExp('^' + k + ':[ \\t]*(.*)$', 'm')) || [])[1]?.trim() || '';
  return {
    name: g('名前'), reading: g('読み'), cat: g('カテゴリー'), slug: g('URLスラッグ'),
    meaning: g('意味'), hill: g('丘のエネルギー'), scope: g('公開範囲'),
    alias: g('別名'), related: g('関連').replace(/^\[|\]$/g, ''),
    body: body.trim(),
  };
}

const PREVIEW = (() => { const i = process.argv.indexOf('--preview'); return i > 0 ? process.argv[i + 1] : null; })();
const local = readdirSync(TERMS).filter((f) => f.endsWith('.md')).map(parseTerm).filter((t) => t && t.scope === '公開可');
console.log('ローカルの公開可:', local.length, '語');

// ---------- 本文から「公開してよい部分」だけを取り出す ----------
//
// 用語ファイルの本文には、読者向けの説明と**内部メモが混在している。**
// そのまま載せると、録画の動画ID＋時刻・型枠の内部事情・未確定の断り書きが公開される。
// 実際に一度公開してしまった（2026-09-28）。以下の3段で止める。

// ① 節ごと落とす（見出しが一致したら、次の ## まで全部捨てる）
const DROP_SECTION = [
  '言ってはいけないこと',  // 講師向けの配慮の指示
  '未確定な点',            // 検証中の断り書き
  '根拠',                  // 録画の出典が並ぶ
  '教材に載せるときの表現案', // 教材制作用
  '講師の考察',            // 内部の考察メモ
];
// 「## 【本人決定 2026-09-23】…」、本人が検証中の【仮説】の節、見出しに「講座限定」「内部のみ」とある節
// （2026-12-03：見出しの行だけが ② で落ち、中身の作図手順が公開されていたのを止めた）
const DROP_SECTION_RE = /^【本人決定|【仮説】|（仮説）|講座限定|内部のみ/;

// ⑥ 地の文の行は、出典の括弧だけを取り除いて残す（2026-12-03）
//    2026-09 版は行ごと落としていたので、末尾に（`動画ID@時刻`）が付いた説明文がまるごと消えていた。
//    引用（> の行）は ④ で、まとまりごと落とす（話し言葉のままなので）
const CITE_PAREN = /[（(][^（）()]*`[^`]*@[^`]*`[^（）()]*[）)]/g;
const CITE_BARE = /`[^`]*@[^`]*`(\s*[〜~・、]\s*`[^`]*@[^`]*`)*/g;
// 話し言葉の直接引用（「…」）が行の半分以上を占める行は、引用と同じく落とす（出典を外すと素の話し言葉が出るため）
const mostlySpeech = (line) => {
  const body = line.replace(/^\s*([-*]|\d+\.)\s+/, '');
  if (body.length < 20) return false;
  const quoted = (body.match(/「[^「」]{12,}」/g) || []).reduce((n, q) => n + q.length, 0);
  return quoted / body.length >= 0.5;
};
// 括弧の中の出典だけを外す。括弧の外にむき出しの出典（文の主語になっているなど）が残る行は、
// 外すと「-  の…」のように文が崩れるので、外さずに残し、② の DROP_LINE で行ごと落とす
// 作業日つきの注記（「（2026-10-23 追記）」「（2026-12-03 本人確認）」「【本人決定 2026-09-24】」）は読者に要らないので外す。
// 「（暫定）」「【暫定】」は、確かさの目安として読者にも見せる（2026-09 版と同じ）
// 根拠の数（「（3回）」「（2本）」「（2回で同じ向き）」）も同じく外す
const DATE_NOTE = /\s*([（(]\s*\d{4}-\d{2}(-\d{2})?[^（）()]*[）)]|【本人(決定|裁定|確認)[^】]*】|[（(]\d+(回|本)[^（）()]{0,12}[）)])/g;
const stripCite = (line) => line.replace(CITE_PAREN, '').replace(DATE_NOTE, '').replace(/[ \t]+$/, '');
void CITE_BARE;

// ② 行ごと落とす（節は残すが、その行だけ捨てる）
const DROP_LINE = [
  /[A-Za-z0-9_-]{11}@\d{2}:\d{2}/,  // 録画の動画ID＋時刻
  /@\d{1,2}:\d{2}/,                  // 動画IDの付かない時刻だけの出典（`@00:49:37`）
  /(OC|本人談)@\d{4}-\d{2}-\d{2}/,    // オープンチャット・本人談の出典
  /mp4_\d{4}-\d{2}-\d{2}/,            // ローカル録画の名前（時刻なしでも）
  /`[A-Za-z0-9_-]{11}`/,              // 動画IDだけ（時刻なし）
  /本DB|DB側|データベース|実在の人物|は書いていない|ここには書かない/, // 内部向けのメモ
  /[^\s`]+\.md/,                      // 内部ファイル名（`仮説一覧.md` `_分析_….md` など）
  /確度|公開範囲|講座限定|内部のみ|サイト掲載/, // DBの管理項目の話
  /録画|字幕|音声|文字起こし|講義で|教材|Notion|仮説一覧|裁定|未特定|未収集|本人に(聞|確)|候補|エージェント|原文|LINEオープンチャット/,
  /OC/,                               // オープンチャットの略称
  /`(確定|暫定|仮説)`/,                 // 確度の値をそのまま書いた行
  /要確認/, /型枠/, /旧版/, /出典[：:]/, /^由来は/, /講義では触れていない/,
  /\d+回目/,                         // 「38回目」など内部の回次
];

// ④ 引用（> の連続した行）は、まとまりごと判定する。1行でも出典・内部の印・文字起こしの訂正（〔〕）・
//    「（同）」があれば、引用全体を落とす（2026-09 版は該当行だけ落とし、引用の前半が残っていた）
const QUOTE_DROP = [/〔/, /（同[）。、]/];
function dropQuoteBlocks(lines) {
  const out = [];
  for (let i = 0; i < lines.length; ) {
    if (!/^\s*>/.test(lines[i])) { out.push(lines[i]); i++; continue; }
    let j = i;
    while (j < lines.length && /^\s*>/.test(lines[j])) j++;
    const block = lines.slice(i, j);
    const bad = block.some((l) => DROP_LINE.some((re) => re.test(l)) || QUOTE_DROP.some((re) => re.test(l)));
    if (!bad) out.push(...block);
    else {
      // 落とした引用を前置きしていた行（「〜こう言っています。」「〜なので、」など）も一緒に落とす
      let k = out.length - 1;
      while (k >= 0 && !out[k].trim()) k--;
      if (k >= 0 && INTRO.test(out[k].trim())) out.splice(k, 1);
    }
    i = j;
  }
  return out;
}
const INTRO = /([、：:]|こう(言|書|説明し|表現し)[^。]*。|次のように[^。]*。|あらためて書いています。)$/;

// ⑤ 中身の行がすべて落ちた表（見出し行と区切り行だけ）を消す
function dropEmptyTables(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i].trim(), b = (lines[i + 1] || '').trim(), c = (lines[i + 2] || '').trim();
    if (a.startsWith('|') && b.startsWith('|-') && !c.startsWith('|')) { i++; continue; }
    out.push(lines[i]);
  }
  return out;
}

function publicBody(md) {
  const out = [];
  let skip = 0; // 落としている節の見出しレベル（0 = 落としていない）
  for (const raw of dropQuoteBlocks(md.split('\n'))) {
    const h = raw.match(/^(#{2,5})\s+(.*)$/);
    if (h) {
      const lv = h[1].length, title = h[2].trim();
      if (skip && lv > skip) continue;          // 落としている節の下位見出し
      skip = 0;
      if (DROP_SECTION.includes(title) || DROP_SECTION_RE.test(title)) { skip = lv; continue; }
    }
    if (skip) continue;
    const line = /^\s*>/.test(raw) ? raw : stripCite(raw);
    if (DROP_LINE.some((re) => re.test(line)) || /〔/.test(line)) continue;
    if (mostlySpeech(line)) continue;
    out.push(line);
  }
  // 見出しだけが残って中身が空になった節を畳む（#### まで）
  const lines = dropEmptyTables(out.join('\n').split('\n'));
  // 見出しは、配下（次の同じか上のレベルの見出しまで）に本文が1行でもあれば残す。
  // 2026-09 版は直後が下位の見出しだと消していたので、「## 誤解を正す」のような親見出しが消えていた
  const lvOf = (l) => ((l.match(/^(#{2,5})\s/) || [])[1] || '').length;
  const kept = lines.filter((l, i) => {
    const lv = lvOf(l);
    if (!lv) return true;
    for (let j = i + 1; j < lines.length; j++) {
      const lj = lvOf(lines[j]);
      if (lj && lj <= lv) return false;
      if (!lj && lines[j].trim()) return true;
    }
    return false;
  });
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ③ 最後の関門：組み上がったブロックに内部情報が残っていたら、止める
const LEAK = /[A-Za-z0-9_-]{11}@\d{2}:\d{2}|@\d{1,2}:\d{2}|(OC|本人談)@\d{4}-\d{2}-\d{2}|\.md|mp4_\d{4}-\d{2}-\d{2}/;
function assertClean(name, blocks) {
  for (const b of blocks) {
    const s = (b[b.type]?.rich_text || []).map((t) => t.text.content).join('');
    if (LEAK.test(s)) throw new Error(`[${name}] 出典が残っています: ${s.slice(0, 80)}`);
  }
}

// ---------- Markdown → Notion ブロック ----------
const rich = (s) => {
  const out = [];
  // **太字** と [表示](URL) に対応。関連語は本文側でリンクにしている前提
  const re = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;
  let last = 0, m;
  const push = (text, opt) => { if (text) out.push({ type: 'text', text: { content: text, link: opt?.link ? { url: opt.link } : null }, annotations: { bold: !!opt?.bold } }); };
  while ((m = re.exec(s))) {
    push(s.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) push(t.slice(2, -2), { bold: true });
    else { const mm = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/); push(mm[1], { link: mm[2] }); }
    last = m.index + t.length;
  }
  push(s.slice(last));
  return out.length ? out : [{ type: 'text', text: { content: s } }];
};

function toBlocks(md) {
  const out = [];
  const lines = md.split('\n');
  let i = 0;
  while (i < lines.length) {
    const L = lines[i];
    const t = L.trim();
    if (!t) { i++; continue; }
    // 表：Notionの表ブロックは作りが重いので、行ごとの箇条書きに落とす
    if (t.startsWith('|') && (lines[i + 1] || '').trim().startsWith('|-')) {
      const head = t.split('|').slice(1, -1).map((x) => x.trim());
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = lines[i].trim().split('|').slice(1, -1).map((x) => x.trim());
        const text = cells.map((c, k) => (head[k] && cells.length > 1 ? `${head[k]}：${c}` : c)).filter(Boolean).join(' ／ ');
        out.push({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rich(text) } });
        i++;
      }
      continue;
    }
    if (t.startsWith('#')) {
      const lv = (t.match(/^#+/) || [''])[0].length;
      const type = lv <= 2 ? 'heading_2' : 'heading_3';
      out.push({ object: 'block', type, [type]: { rich_text: rich(t.replace(/^#+\s*/, '')) } });
      i++; continue;
    }
    if (t.startsWith('> ')) {
      out.push({ object: 'block', type: 'quote', quote: { rich_text: rich(t.slice(2)) } });
      i++; continue;
    }
    if (/^[-*]\s+/.test(t)) {
      out.push({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rich(t.replace(/^[-*]\s+/, '')) } });
      i++; continue;
    }
    if (/^\d+\.\s+/.test(t)) {
      out.push({ object: 'block', type: 'numbered_list_item', numbered_list_item: { rich_text: rich(t.replace(/^\d+\.\s+/, '')) } });
      i++; continue;
    }
    // 段落（続く行をまとめる）
    const buf = [t]; i++;
    while (i < lines.length && lines[i].trim() && !/^([-*#>|]|\d+\.)/.test(lines[i].trim())) { buf.push(lines[i].trim()); i++; }
    out.push({ object: 'block', type: 'paragraph', paragraph: { rich_text: rich(buf.join('')) } });
  }
  return out;
}

if (PREVIEW) {
  const t = local.find((x) => x.name === PREVIEW);
  if (!t) { console.log('公開可の語に見つかりません:', PREVIEW); process.exit(1); }
  const body = publicBody(t.body);
  assertClean(t.name, toBlocks(body));
  console.log(`── ${t.name}（公開される本文）──
意味: ${t.meaning}

${body}`);
  process.exit(0);
}

// ---------- Notion側を読む ----------
// 空文字でも空配列を返す＝Notion側の値が消える。前の取り込みの残骸を確実に消すために必要
const rt = (s) => (s ? [{ type: 'text', text: { content: s } }] : []);
const plain = (p) => (p ? (p.rich_text || p.title || []).map((x) => x.plain_text).join('') : '');

let cur, rows = [];
do {
  const r = await api('/databases/' + DB + '/query', 'POST', { page_size: 100, start_cursor: cur });
  rows.push(...r.results);
  cur = r.has_more ? r.next_cursor : null;
} while (cur);
console.log('Notionの既存:', rows.length, '件\n');

// 対応づけ：① スラッグ一致 ② 名前完全一致 ③ Notion名「A / B」のどちらかが一致
const bySlug = new Map(rows.map((r) => [plain(r.properties['URLスラッグ']), r]));
const byName = new Map(rows.map((r) => [plain(r.properties['名前']), r]));
const byAlias = new Map();
for (const r of rows) for (const part of plain(r.properties['名前']).split(/\s*[/／]\s*/)) if (part) if (!byAlias.has(part)) byAlias.set(part, r);

const used = new Set();
const match = (t) => {
  for (const cand of [bySlug.get(t.slug), byName.get(t.name), byAlias.get(t.name)]) {
    if (cand && !used.has(cand.id)) { used.add(cand.id); return cand; }
  }
  return null;
};

let created = 0, updated = 0, hidden = 0;
for (const t of local.sort((a, b) => a.name.localeCompare(b.name, 'ja'))) {
  const row = match(t);
  const props = {
    '名前': { title: rt(t.name) },
    '読み': { rich_text: rt(t.reading) },
    '意味': { rich_text: rt(t.meaning) },
    'URLスラッグ': { rich_text: rt(t.slug) },
    '丘のエネルギー': { rich_text: rt(t.hill) },
    'カテゴリー': t.cat ? { select: { name: t.cat } } : undefined,
    '公開ステータス': { status: { name: '公開' } },
  };
  for (const k of Object.keys(props)) if (props[k] === undefined) delete props[k];

  const blocks = toBlocks(publicBody(t.body));
  assertClean(t.name, blocks);
  if (row) {
    updated++;
    const oldName = plain(row.properties['名前']);
    console.log(`  更新 ${t.name}${oldName !== t.name ? `（旧「${oldName}」）` : ''}  本文 ${blocks.length}ブロック`);
    if (APPLY) {
      await api('/pages/' + row.id, 'PATCH', { properties: props });
      let c2 = null;
      const oldIds = [];
      do {
        const old = await api('/blocks/' + row.id + '/children?page_size=100' + (c2 ? '&start_cursor=' + c2 : ''));
        oldIds.push(...(old.results || []).map((b) => b.id));
        c2 = old.has_more ? old.next_cursor : null;
      } while (c2);
      for (const id of oldIds) await api('/blocks/' + id, 'PATCH', { archived: true });
      for (let i = 0; i < blocks.length; i += 100) await api('/blocks/' + row.id + '/children', 'PATCH', { children: blocks.slice(i, i + 100) });
    }
  } else {
    created++;
    console.log(`  新規 ${t.name}  本文 ${blocks.length}ブロック`);
    if (APPLY) {
      const page = await api('/pages', 'POST', { parent: { database_id: DB }, properties: props });
      for (let i = 0; i < blocks.length; i += 100) await api('/blocks/' + page.id + '/children', 'PATCH', { children: blocks.slice(i, i + 100) });
    }
  }
}

// ---------- 隠すページは名指しだけ ----------
// **既定は「残す」。** ローカルDBに無いというだけで隠すと、有効な語が消える。
const HIDE = {
  // 流年の技術名。方針として、測り方・目盛り・作図手順は公開しない。
  // 「西谷式」は他の手相家の名前でもある（広報方針でも名指しはしない）
  'nishitani-ryunen': '流年の技術名／他の手相家の名前',
  'vertical-ryunen': '流年の技術名',
  'mayonery-ryunen': '流年の技術名',
  'life-line-ryunen': '流年の技術名',
  'finger-basis-method': '流年の基準の取り方',
  'three-division-method': '流年の基準の取り方',
  'ryuunenhou': '流年の技術名（ローカルDBでも講座限定）',
  // 同じ語が二重に登録されているもの。本体に統合して、こちらを隠す
  'masukakesen': '「マスカケ」に統合',
  'henkeimasukakesen': '「変形マスカケ」に統合',
  'henkei-masukake-line': '「変形マスカケ」に統合',
  'triangle-sankaku': '「トライアングル」に統合',
  'square-shikaku': '「スクエア」に統合',
  'hoshi': '「スター」に統合',
  'wart': '「ほくろ / イボ」に統合',
};

console.log('\n── 隠すページ（名指しのみ）──');
for (const r of rows) {
  const slug = plain(r.properties['URLスラッグ']);
  if (used.has(r.id) || !HIDE[slug]) continue;
  const st = r.properties['公開ステータス']?.status?.name || '';
  if (st === '下書き') continue;
  hidden++;
  console.log('  隠す ' + plain(r.properties['名前']).padEnd(20, '　') + ' ← ' + HIDE[slug]);
  if (APPLY) await api('/pages/' + r.id, 'PATCH', { properties: { '公開ステータス': { status: { name: '下書き' } } } });
}

const keep = rows.filter((r) => !used.has(r.id) && !HIDE[plain(r.properties['URLスラッグ'])]);
console.log('\n── そのまま残すページ（ローカルDBに無いが有効な語）:', keep.length, '件 ──');
console.log('  ' + keep.map((r) => plain(r.properties['名前'])).join(' / '));
console.log('  ※ いずれローカルDBに起こすと、本文を厚くできる');

console.log(`\n${APPLY ? '書き込みました' : 'ドライラン（書き込みなし）'}: 新規 ${created} ／ 更新 ${updated} ／ 非表示 ${hidden}`);
if (!APPLY) console.log('実際に反映するには --apply を付けて実行してください');
