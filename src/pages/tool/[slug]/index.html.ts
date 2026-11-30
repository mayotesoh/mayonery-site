/**
 * 合言葉つきのツール  /tool/<slug>/
 *
 * 講座の受講生・購入者向けのツール（手相流年ツール ryunen/、命式ツールの購入者版 meishiki/）。**中身は AES-256-GCM で暗号化されていて、
 * 合言葉を入れないと読めない。** ツールには講座限定の中身が入っているので、
 * このリポジトリ（PUBLIC）にも配信するページにも平文を置かない。
 *
 * データの出どころ: 非公開リポジトリ mayotesoh/mayonery-kantei（鑑定書と同じ。deploy.yml が .kantei/ に取得）
 *   .kantei/ryunen/payload.json … { slug, iter, salt, iv, ct }（暗号文とURLの slug だけ）
 *   .kantei/ryunen/shell.html   … 合言葉を聞いて復号する殻
 * **URLの slug も非公開リポジトリ側にある**ので、このファイルを読んでもURLは分からない。
 *
 * **殻のHTMLをここに書き写さないこと。** 正本は
 * `クロード広場/手相流年ツール/tools/publish_web.py` の SHELL。
 *
 * sitemap から除外してある（astro.config.mjs の filter。パスが /tool/ で始まるものだけ）。
 * サイト内のどこからもリンクしないこと。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd(), '.kantei');
const TOOLS = [
  { dir: 'ryunen', label: '流年ツール' },
  { dir: 'meishiki', label: '命式ツール（購入者版）' },
];

type Payload = { slug: string; iter: number; salt?: string; iv: string; ct: string; [k: string]: unknown };

/** 非公開リポジトリが取れない環境でもビルドを落とさない。ツールごとに、あるものだけページにする。 */
export function getStaticPaths() {
  const out: { params: { slug: string }; props: { payload: Payload; shell: string } }[] = [];
  for (const t of TOOLS) {
    const payloadFile = path.join(ROOT, t.dir, 'payload.json');
    const shellFile = path.join(ROOT, t.dir, 'shell.html');
    if (!fs.existsSync(payloadFile) || !fs.existsSync(shellFile)) {
      console.warn(`[tool] .kantei/${t.dir}/ が見つかりません。${t.label}のページは作りません。`);
      continue;
    }
    try {
      const payload: Payload = JSON.parse(fs.readFileSync(payloadFile, 'utf-8'));
      if (!/^[0-9a-f]{16,64}$/.test(payload.slug || '')) {
        console.warn(`[tool] ${t.label}: slug の形が想定と違うので作りません`);
        continue;
      }
      console.log(`[tool] ${t.label} 1件`);
      out.push({ params: { slug: payload.slug }, props: { payload, shell: shellFile } });
    } catch (e) {
      console.warn(`[tool] ${t.label}: 読めませんでした (${e})`);
    }
  }
  return out;
}

export function GET({ props }: { props: { payload: Payload; shell: string } }) {
  const { slug, ...crypto } = props.payload;   // 殻に渡すのは暗号文だけ
  const html = fs.readFileSync(props.shell, 'utf-8').replace('__PAYLOAD__', () => JSON.stringify(crypto));
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
