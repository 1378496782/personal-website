import path from "node:path";
import rss from "@astrojs/rss";
import { getSortedPosts } from "@utils/content-utils";
import { url } from "@utils/url-utils";
import type { APIContext } from "astro";
import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";
import { siteConfig } from "@/config";

const parser = new MarkdownIt();
// MarkdownIt doesn't resolve relative diagrams through Astro's asset pipeline.
const diagrams = import.meta.glob<string>("/src/content/posts/**/*.svg", {
	eager: true,
	query: "?url&no-inline",
	import: "default",
});

function stripInvalidXmlChars(str: string): string {
	return str.replace(
		// biome-ignore lint/suspicious/noControlCharactersInRegex: https://www.w3.org/TR/xml/#charsets
		/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFDD0-\uFDEF\uFFFE\uFFFF]/g,
		"",
	);
}

export async function GET(context: APIContext) {
	const blog = await getSortedPosts();

	return rss({
		title: siteConfig.title,
		description: siteConfig.subtitle || "No description",
		site: context.site ?? "https://fuwari.vercel.app",
		items: blog.map((post) => {
			const content =
				typeof post.body === "string" ? post.body : String(post.body || "");
			const cleanedContent = stripInvalidXmlChars(content);
			return {
				title: post.data.title,
				pubDate: post.data.published,
				description: post.data.description || "",
				link: url(`/posts/${post.slug}/`),
				content: sanitizeHtml(parser.render(cleanedContent), {
					allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img"]),
					transformTags: {
						img(tagName, attribs) {
							const src = attribs.src;
							if (src?.startsWith("./") && context.site) {
								const key = path.posix.join(
									"/src/content/posts",
									path.posix.dirname(post.id),
									src,
								);
								const asset = diagrams[key];
								if (asset) attribs.src = new URL(asset, context.site).href;
							}
							return { tagName, attribs };
						},
					},
				}),
			};
		}),
		customData: `<language>${siteConfig.lang}</language>`,
	});
}
