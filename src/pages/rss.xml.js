// ブログのRSS。記事は Notion から取る（Astro の content collection は使っていない）。
// 判定は src/pages/blog/index.astro と同じ：ステータスが「公開」で、日付が未来でないもの。
import rss from '@astrojs/rss';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { safeFetchJson } from '../lib/safeFetch';
import { fetchBlocksMap } from '../lib/notion';

/** Notion のブロックから、RSS の要約にする文章を作る */
function summarize(blocks, max = 200) {
	const text = (blocks || [])
		.filter((b) => b.type === 'paragraph' && b.paragraph?.rich_text?.length)
		.map((b) => b.paragraph.rich_text.map((t) => t.plain_text).join(''))
		.join(' ')
		.replace(/\s+/g, ' ')
		.trim();
	if (!text) return '';
	return text.length > max ? text.slice(0, max) + '…' : text;
}

export async function GET(context) {
	const apiKey = import.meta.env.NOTION_API_KEY;
	const databaseId = import.meta.env.NOTION_BLOG_ID;

	const data =
		!apiKey || !databaseId
			? { results: [] }
			: await safeFetchJson(
					`https://api.notion.com/v1/databases/${databaseId}/query`,
					{
						method: 'POST',
						headers: {
							Authorization: `Bearer ${apiKey}`,
							'Notion-Version': '2022-06-28',
							'Content-Type': 'application/json',
						},
						body: JSON.stringify({
							sorts: [{ property: '日付', direction: 'descending' }],
						}),
					},
					{ results: [] }
				);

	const now = Date.now();
	const posts = (data.results || [])
		.filter((post) => {
			const status =
				post.properties['ステータス']?.status?.name ||
				post.properties['ステータス']?.select?.name ||
				'';
			if (status !== '公開') return false;
			// 予約投稿：日付が未来の記事は、その日時が来るまで出さない
			const dateStr = post.properties['日付']?.date?.start;
			if (dateStr && new Date(dateStr).getTime() > now) return false;
			return true;
		})
		.slice(0, 30); // RSSは直近30件まで

	// 要約のために本文をまとめて取る（取れなくてもRSSは出す）
	const blocksMap = apiKey ? await fetchBlocksMap(posts.map((p) => p.id), apiKey) : {};

	return rss({
		title: `${SITE_TITLE}｜ブログ`,
		description: SITE_DESCRIPTION,
		site: context.site,
		items: posts.map((post) => {
			const title = post.properties['タイトル']?.title?.[0]?.plain_text || '無題';
			const slug = post.properties['URLスラッグ']?.rich_text?.[0]?.plain_text || post.id;
			const dateStr = post.properties['日付']?.date?.start;
			const categories =
				post.properties['カテゴリー']?.multi_select?.map((t) => t.name) || [];
			return {
				title,
				link: `/blog/${slug}/`,
				pubDate: dateStr ? new Date(dateStr) : undefined,
				description: summarize(blocksMap[post.id]),
				categories,
			};
		}),
		customData: '<language>ja</language>',
	});
}
