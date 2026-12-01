# CLAUDE.md — ロジカル手相学サイト 引き継ぎメモ

> このファイルは新しい Claude Code セッションが最初に読む引き継ぎ資料です。
> 2026-07-13 に `C:\Users\mayonery\mayonery-site` → `C:\Users\mayonery\占いサイト\mayonery-site` へ移動しました。

## サイト概要
- 手相「ロジカル手相学」の **Astro 静的サイト**。GitHub Pages で公開 → **mayonery.jp**
- リポジトリ: `mayotesoh/mayonery-site`（**PUBLIC**。秘密情報を絶対にコミットしない）
- コンテンツ（用語集・ブログ・クイズ）は **Notion DB をビルド時に取得**して静的化
- `main` へ push で GitHub Actions がデプロイ。**毎時00分**の cron 再ビルドも設定済み（2026-09-03 に毎日06:00から変更）（`.github/workflows/deploy.yml`）
- デプロイ手動起動: `gh workflow run deploy.yml --ref main`（`.env` の GITHUB_TOKEN は期限切れ。`gh` CLI は認証済みで使える）

## Notion の一括編集は Claude Code が直接やる（最速・確実）
- `tools/*.mjs`（Node、`fetch` で Notion REST を直叩き、`.env` からトークン読込。SDK不使用）
- トークン: `.env` の `NOTION_API_KEY`（無ければ `NOTION_API_KEY2`）。**値はここに書かない**
- Notion API は `page_size` 既定100 → **必ずページネーション**（`start_cursor`/`has_more`/`next_cursor`）
- rich_text のリンクは**絶対URL必須**（`https://mayonery.jp/...`）
- 主なスクリプト: 用語登録=`notion_import.mjs`＋`glossary_terms.mjs` / クイズ=`quiz_import.mjs` / 重複解消=`glossary_dedupe.mjs` / 関連リンク=`glossary_crosslink.mjs` / カテゴリ付与=`quiz_categorize.mjs` / 記事公開=`publish_quiz_article.mjs`
- **GAS を挟む必要はない**。Gemini 無料枠(1日20回)の制約も回避できる

### Notion DB ID（`.env`ではなくスクリプトに直書きの箇所あり）
- 用語集: `344a43543ec2805e9409e969a3f3f651`
- クイズ: `347a43543ec2805f82f2cbb58642599e`
- ブログ・記事: `347a43543ec2804d96e9dc5edd3441a5`（`.env`の値は壊れているため直指定）
- クイズDBスキーマ: 問題文(title) / 選択肢1-4(rich_text) / 正解の番号(rich_text "1"-"4") / 解説(rich_text) / カテゴリー(select)

## GAS（自動化）
- `gas/` は **.gitignore 済み**（LINEトークン直書きのため公開repoに載せない）
- Drive→用語集、SNS下書き、自動ブログ等の自動化コードは GAS 側にある
- スクリプトプロパティ設定は `gas/Config.gs` のコメント参照。X の認証情報(`X_API_KEY`等)は投入済みの見込み／Threads は開発者登録が難航中で保留

## 鑑定書ページ `/kanteisho/<token>/`（2026-10-02 追加）

お客様個人の手相鑑定書。**中身は暗号化されていて、合言葉を入れないと読めない。**

- **なぜ暗号化するか**：このサイトは GitHub Pages で、**パスワード保護もアクセス制限もできない**。
  URLが分かれば誰でもアクセスできるので、配信するのは暗号文だけにして、復号はブラウザの中でやる
- 暗号は AES-256-GCM。鍵は PBKDF2-HMAC-SHA256（31万回）で合言葉から作る。復号はブラウザ標準の WebCrypto
- データは**非公開リポジトリ `mayotesoh/mayonery-kantei`**。
  `deploy.yml` が読み取り専用のデプロイキー（Secrets の `KANTEI_DEPLOY_KEY`）で `.kantei/` に取ってくる。
  **`.kantei/` は .gitignore 済み。このリポジトリにお客様のデータは一切入らない**
- ページは `src/pages/kanteisho/[token]/index.html.ts`（静的エンドポイント）。
  **殻のHTMLをここに書き写さないこと。** 正本は `クロード広場/鑑定書/tools/encrypt.py` の `SHELL` で、
  非公開リポジトリの `shell.html` はその書き出し。片方だけ直すと復号できなくなる
- **sitemap から除外済み**（`astro.config.mjs` の `filter`）。ページにも `noindex` を入れてある。
  **サイト内のどこからもリンクしないこと**（`/kantei/` は別物の公開ページ。混同しない）
- 鑑定書の追加・取り下げは `クロード広場/鑑定書/tools/publish.py`。サイト側は何もしなくてよい
- 鑑定書が0件でも、非公開リポジトリが取れなくてもビルドは通る（`continue-on-error` と空配列）

## 既知の注意点
- 用語集は `公開ステータス=下書き` の分をサイト非表示にする設計
- YouTube埋め込みは `youtube-nocookie.com/embed` ＋ iframe `allow="...encrypted-media..."`（Firefoxで「再生できません」になるのを回避）
- 動画は**ビルド時にRSS**取得（`https://www.youtube.com/feeds/videos.xml?channel_id=UC8FyvgMTWWN77utbwmtAX8w`）。クライアント側rss2jsonは使わない

## 現在の未完タスク
- **ブログ更新→SNS自動投稿**（検討中）。方針: GASのSNSパイプラインをブログDBにも拡張。まず X で「承認ゲート付き」がおすすめ。ブロッカーは Threads の開発者登録と、X の疎通テスト未実施

## メモリについて
- 過去メモは `C:\Users\mayonery\.claude\projects\C--Users-mayonery-------mayonery-site\memory\` にコピー済み（`mayonery-architecture.md` / `gemini-quota-gotcha.md`）

## 講座LP（2026-09-18 公開）
- `public/lp/honkouza/`（手相学大全（マンツーマン）・深緑）／`public/lp/tesou-video/`（全7章セット・藍）／`public/lp/session/`（鑑定攻略セッション・栗）。**Astroを通さない静的HTML**。CSSは `lp-` 接頭辞、共通の style.css＋ページ別CSS。GAタグ入り
- 制作資料（戦略・コピー・調査）は `../lp-honkouza/`・`../lp-video7/`（非公開フォルダ）。公開版の正本はこのリポジトリ側
- 講座一覧→LPの対応は `src/pages/kouza/index.astro` と `[slug].astro` の `LP_BY_SLUG`
- 用語集・クイズ・ブログ末尾の案内は `src/components/LearnCta.astro`（→ /lp/tesou-video/）
- `/tokushoho/`：氏名・住所・電話番号は「請求時に開示」。**開示請求が来たら遅滞なくメールで回答**
- 注意：`tools/fl_kouza_import.mjs` を再実行すると、7章セットの説明（質問4回）がFL側の古い説明（各章に質問）に戻る
- サイトの導線：ナビは「ホーム／鑑定を受ける／手相を学ぶ▾／無料で学ぶ▾／ブログ／占い師の方へ▾／自己紹介／予約」。講座を足したら `src/pages/manabu.astro`（いまの自分から選ぶ）と `service.astro`（目的別3入口）とナビの「手相を学ぶ▾」を更新
  - **ブログは2026-12-02にトップ階層へ独立**（それまで「無料で学ぶ▾」の中）。フッターにも追加した
  - トップ階層が8項目になり、769〜1199px で「予約」が2行目に落ちたので、その幅だけ `.nav-item` の余白と文字を詰める media query を `Layout.astro` に入れてある。**項目を増やすときはこの幅で見ること**
## 講座の価格（2026-09-25 全面改定・公開済み）

- **価格を直す場所は4つ。** Notion講座DB（`NOTION_KOUZA_ID`）／LP3本／**`src/pages/manabu.astro`**／**`src/pages/service.astro`**。
  **後ろの2つは価格が直書きなので、忘れると古い額が残る**
- 一括更新は `node tools/kouza_update_2026-09.mjs`（`--apply` を付けるまで書き込まないドライラン方式）
- **税の基準**：マヨネリは税込表示（`/tokushoho/` にも明記）。FL側は税抜入力でサイトが×1.1する。
  **税抜を1,000円刻みのキレイな数字にして、両サイトで同じ税込額が出るようにしてある**
- **教材のページ数は書かない。**「600ページ超え」までにとどめる（本人指示。教材が増減しても文言が古くならないように）
- **「流年アナログ・デジタル実践」は全7章セットに含まれない／本講座には含まれる。** LPの4か所に明記済み
- LP3本の `style.css` は**同一ではない**。ページ別CSSが `--lp-green` を上書きして色を分けている。共通部分は3本ともに入れる
- 経緯と根拠は `../../クロード広場/手相のマヨネリ攻略/引き継ぎ書.md` の 4-44／4-45／4-46

- 表示速度（2026-09-18）：ページ切り替えのスライドは廃止（`<html transition:animate="none">`）。ロゴは `/logo-96.*`、トップのYouTubeはサムネイル→押したら再生（`.yt-lite`）。重い `favicon.png`(288KB) を表示用に使わないこと

## 思考整理タロット `/tarot/`（2026-11-29 移植）

- **正本は `クロード広場/命式ツール/tarot.js`**（78枚のデータ）。サイト側の `src/data/tarot-deck.js` はそこから生成した写し。
  カードを直したら命式ツール側を直してから作り直す（生成は `tools/` に一時スクリプトを置いて `createRequire` で読み、`pickLabel`/`subLabel` を文字列に展開するだけ）
- 絵はライダー版（1909年・パブリックドメイン）。画像は `public/tarot-cards/<id>.webp`（78枚・約1.6MB。命式ツールの `dist-web/tarot/*.jpg` を sharp で webp q62 に変換）
- **無料で使えるのは 1枚引き と 2枚（今の状況・どうするか）まで。**
  3枚以上の並べ方（3枚・5枚・ヘキサグラム・ケルト十字・ホースシュー・自由に並べる）と、
  読み解きの登録（カードごとの自分の解釈・問いの項目の追加）は**入れていない**＝流年ツール／手相ボードと同じ扱いで「購入者・受講者専用」のぼかし札にしてある
  - 無料の範囲を変えるときは `src/data/tarot-deck.js` の `SPREADS` の `free: true/false` を切り替える（画面側は自動で 🔒 が付く）
  - 選べない並べ方を選ぶと、ロック枠へスクロールして枠が光るだけで切り替わらない
- ページ切り替え（ClientRouter）対応：`<script is:inline data-astro-rerun>` ＋ `setupTarot()` ＋ `app.dataset.tarotBound`。
  **`define:vars` は使わないこと**（トップレベルの `const` が再実行で衝突する）。データは `<script type="application/json" id="tarotDeckData">` から読む
- ナビ「無料で学ぶ▾」に「🃏 思考整理タロット」を追加（それまで `/tarot` はどこからもリンクされていなかった）

## メタ情報（canonical・OGP・description）2026-11-29 第3便

- **`src/layouts/Layout.astro` が全部まとめて出す。** ページ側は `<Layout title="…" description="…">` を渡すだけ
  - 渡せるもの：`title`／`description`（省略時は `consts.ts` の `SITE_DESCRIPTION`）／`image`（省略時は `/ogp-default.png`）／`noindex`／`ogType`（記事は `"article"`）
  - 出るもの：canonical、`<link rel="sitemap">`、og:type/site_name/locale/url/title/description/image、twitter:card（summary_large_image）ほか
- **OGP既定画像は `public/ogp-default.png`（1200×630）。** sharp のSVG描画で作った（本文は `手相のマヨネリ／根本解決の手相鑑定・手相講座／mayonery.jp`）。
  作り直すときは同じ手でよい（WindowsのYu Gothicが使える）
- LP3本は Astro を通さないので、**`public/lp/*/index.html` の `<head>` に直書き**。それぞれ `ogp.png`（色違い：深緑／藍／栗）を同じフォルダに置いてある
- 動的ページの description
  - ブログ：本文のはじめの段落から118字。**アイキャッチをOGPに使うのは、Notionの `rich_text` にURLを直接入れた場合だけ**（`files` の署名つきURLは1時間で切れるため）
  - 用語集：「名前（読み）の意味と見方。」＋「意味」／クイズ：問題文／講座：タイトル＋レベル＋価格＋本文はじめ
- `/test/`（Notion通信テスト）と `/self-shindan/`（転送）は **noindex ＋ sitemap から除外**（`astro.config.mjs` の `filter`）
- Astroのスターターの残骸（`BaseHead.astro`・`BlogPost.astro`・`Header.astro`・`Footer.astro`・`HeaderLink.astro`・`FormattedDate.astro`）は**削除した**。canonical/OGP はこれらではなく Layout にある
- **RSS（`/rss.xml`）は Notion 対応済み**（2026-12-02）。`src/pages/rss.xml.js` がブログDBを直接 query する。
  公開判定は `blog/index.astro` と同じ（`ステータス=公開` かつ日付が未来でない）。直近30件・要約は本文はじめ200字・カテゴリー付き。
  全ページの `<head>` に `<link rel="alternate" type="application/rss+xml">` が入っている（Layout が出す）

## ビルド時間と不要ファイル（2026-11-29 第4便）

- **ビルドは約48秒 → 約18秒。** 用語集・ブログ・講座の本文（Notionのブロック）を、
  ページを組み立てるときに1件ずつ取っていたのをやめ、**`getStaticPaths` の中でまとめて取る**ようにした
  - 共通処理は `src/lib/notion.ts` の `fetchBlocksMap(ids, apiKey)`。同時実行は3本（Notionの429を避けるため。増やすと逆に遅くなる）
  - 取った本文は props（`blocks`）でページに渡す。**ページ側で `safeFetchJson` を呼び直さないこと**
  - クイズは本文を使っていないので対象外
- **未参照の画像17枚（約5.9MB）を削除**（`public` が 21MB → 15MB）
  - `mayonery.png`（控えは `../lp-honkouza/design/references/mayonery.png`。LPは `fv-mayonery.webp` を使う）
  - `favicon.png`（288KB。表示には `favicon-48.png` を使う）
  - 手相診断の旧PNG12枚（`lifeline_*.png` ほか）。今は `public/shindan/*.webp` を `/shindan/${Q.img}.webp` で読んでいる
  - `image/no-image.png`、`blogimg/sindan.png`、`blogimg/手相のマヨネリ.png`
  - **注意**：`public/shindan/*.webp` と `public/tarot-cards/*.webp` はJSでパスを組み立てているので、
    ファイル名で grep しても見つからない。「未参照」と判定して消さないこと
- **`/test/`（Notion通信テスト）は削除した。** 誰でも開けるURLにNotionの記事タイトルが出ていたため

### 本文キャッシュ（2026-11-29 追記。429対策）

並列で取るだけだと Notion に 429 を返され、**`retry-after: 36秒`** で止められてビルドが50〜100秒に伸びた。
そこで `src/lib/notion.ts` が**前回取った本文をディスクに残し、`last_edited_time` が変わったページだけ取り直す**。

- 置き場所は `.notion-cache/blocks.json`（.gitignore 済み）。GitHub Actions では `actions/cache` で回ごとに引き継ぐ
  （キー `notion-blocks-${{ github.run_id }}`、`restore-keys: notion-blocks-`）
- 実測：キャッシュなし約26秒 → **キャッシュありで約10秒**（もとは約48秒）
- **キャッシュしないもの**
  - 本文が空で返ってきたページ（取得失敗かもしれないので次回また取る）
  - **Notion に直接上げた画像・ファイルを含むページ**。署名つきURLが1時間で切れるため、
    キャッシュに残すと死んだURLをページに書いてしまう（`hasExpiringUrl`）。毎回取り直す
- キャッシュを捨てたいときは `.notion-cache/` を消すだけ。消してもビルドは通る

## 文体とデザインのルール（2026-12-02 AI感対策・第1便）

**なぜ**：サイトに「AIが作った感」があった。原因は、**先生が書いた部分（用語集・クイズ・ブログ）と、
飾りのページ（トップ・自己紹介・予約・サービス）とで文体が別人**になっていたこと。

### 正しい文体は「用語集」にある

用語集は先生ご自身の言葉で、これが**正本**。ここに寄せる。

> 手相は良い相・悪い相を数えるものではない、という原則。どの要素にも活きる環境と活きない環境があり、
> 見るのは良いか悪いかではなく、いま置かれている環境に合っているか。（用語集「手相は吉凶じゃない」）

- **盛らない。** 「最強」「最も」「完璧」「素晴らしい」を使わない
- **具体を並べる。**「朝起きて仕事をする、外出する、子育てをする」のように生活のレベルで
- **例外を一緒に書く。**「金星丘がそれほど大きくなくても、蛇口がしっかりしていれば休めばまた動ける」
- **感嘆符を連発しない。** 落ち着いた平叙文で終える
- **鉤括弧は用語にだけ。** 強調に使わない（「丘」は可、「論理的」は不可）
- **「〜ではなく〜」は迷信を訂正するときだけ。**「寿命ではなく転機」は先生の教え方そのものなので**使ってよい**。
  キャッチコピーの飾りに流用すると、とたんにAIっぽくなる

### 装飾の絵文字は置かない

- ナビ・見出し・カードのアイコンに絵文字を使わない（2026-12-02 に計27個を削除）
- **残してよい絵文字**：🔒（ロック表示）／🔍（検索窓）／⭕❌（クイズの正誤）／
  Notionのコールアウトから来る絵文字／**手相学会ページの 😅🫤😵🙇**
  - 学会ページのものは**参加者さんの実際の質問文**。本物の人の声なので、消すとかえってAIっぽくなる
- カラフルな絵文字は緑基調のデザインから浮き、クリップアートに見える

### その他

- **同じ行き先・同じ文言のボタンを並べない**（トップに「✋無料手相・性格診断を試す」「🔮無料の手相診断を試す」が
  2つ並び、どちらも `/shindan` に飛んでいた。2026-12-02 に「無料の手相診断を試す」＋「鑑定メニューを見る」に）
- 同じ一文を複数ページに置かない（`/` と `/about` に同じキャッチコピーがあった）
- **コード内のコメントも対象。** このリポジトリは PUBLIC。「🌟 強力なコード」「【完全版フィルター】」のような
  自画自賛や絵文字を書かない。何をしているかだけ書く

### 点検のしかた

`tools/` に置かずスクラッチで回しているが、やり方は以下。

- 装飾絵文字の棚卸し：`src/**/*.astro` を `[\U0001F300-\U0001FAFF\u2600-\u27BF]` で拾い、矢印と罫線を除く
- 文章のクセ：`dist/*/index.html` からタグを落として「ではなく」「鉤括弧強調」「最上級」を数える。
  **用語集・クイズは先生の文章なので件数が多くても正常**（迷信の訂正に「ではなく」を使うため）

## 新・手相診断（2026-12-02 着手）

写真から機械に線を探させるのではなく、**ユーザーが点を置き、サイトが幾何計算する**方式。
サーバー不要・写真はブラウザの外に出ない。

### 入力（本人指示 2026-12-02）

- **三大線は3点ピック**（始点・中間・終点）→ 二次曲線を起こす。複数本ある場合は追加できるように
- **手形は4点ピック** → 縦横比で 縦長（月丘重視）／四角・横長（金星丘重視）
- **指の長さは2点ピック**
- 向き・長さ・反りは3点から計算で出る。長さは手のひら幅に対する割合で持つ

### 三大線は「起点の丘から行き先の丘へ」で読む

用語集「三大線」より。**行き先の丘が軸の大半を決める**ので、丘マップが要になる。

- 生命線＝第一火星丘 → 地丘
- 頭脳線＝第一火星丘 → 第二火星丘（現実）または月丘（理想）
- 感情線＝第一火星丘・水星丘 → 木星丘・土星丘

### 起点の「高さ」の基準（本人指示）

- **感情線**＝水星丘と第二火星丘の間（小指側の縁）から出るのが基本。そこより高いか低いかで判断
- **頭脳線・生命線**＝木星丘と第一火星丘の間（親指側の縁）が基本

**どちらも「指の付け根の丘の下端」にあたる。** つまり校正すべき数値は実質 `vFinger` ひとつ。

### 丘マップ校正ツール `/tool/kyu-map/`

- **Astroを通さない静的HTML**（`public/tool/kyu-map/index.html`）。手相ボードと同じ方式なので
  ClientRouter の制約（`define:vars` 不可など）を踏まえなくてよい
- `/tool/` は astro.config.mjs の sitemap filter で除外済み。HTML に `noindex, nofollow` も入れてある。
  **どこからもリンクしないこと**
- 写真 → 4点ピック（①人差し指付け根 ②小指付け根 ③小指側手首 ④親指側手首）→ 射影変換で
  手のひらを単位正方形に正規化 → 丘を (u,v) の長方形として重ねる
  - `u` = 0 親指側の縁 → 1 小指側の縁／`v` = 0 指の付け根 → 1 手首
  - **写真の角度・大きさ・左右の手に影響されない**（4隅が誤差0で対応することを確認済み）
  - 左手・右手の切り替えは不要。解剖学的な場所の順に置けば自動で合う
- スライダー12本で境目を調整し、確定した比率を JSON で書き出す。localStorage に比率だけ保存
  （写真の上の座標は保存しない）
- **この比率が決まらないと、起点の高さも行き先の丘判定も作れない。** 診断本体の前提

### 未決

- **無料の範囲**（3線・手形・指の長さまで無料か、どこから受講者限定か）。
  流年ツール・タロットと同じ判断が要る
- 写真がない人向けの選択式バージョン（新しく作る方針。旧12問版は作り直し）
- 相性診断は2人ともトレース。これとは別に写真なし版も作る
