import { getCollection, type CollectionEntry } from "astro:content";
import { categories, postPath, type Lang } from ".";

type Post = CollectionEntry<"blog">;

export const postLang = (p: Post): Lang => (p.id.startsWith("es/") ? "es" : "en");
export const postSlug = (p: Post) => p.id.split("/").pop()!;
const enSlug = (p: Post) => (postLang(p) === "en" ? postSlug(p) : p.data.translationOf);

export async function getPosts(lang: Lang) {
  return (await getCollection("blog", (p) => postLang(p) === lang)).sort((a, b) => +b.data.pubDate - +a.data.pubDate);
}

// The same post's URL in each language that has it.
export async function postAlternates(post: Post) {
  const key = enSlug(post);
  const all = await getCollection("blog", (p) => enSlug(p) === key);
  return Object.fromEntries(all.map((p) => [postLang(p), postPath(postLang(p), postSlug(p))])) as Partial<Record<Lang, string>>;
}

// Category keys that have at least one post in this language, so empty categories get no page or link.
export async function usedCategories(lang: Lang) {
  const used = new Set((await getPosts(lang)).flatMap((p) => p.data.categories));
  return Object.keys(categories).filter((k) => used.has(k));
}

// Up to `n` other posts in the same language: those sharing the most categories first, then the newest.
export async function relatedPosts(post: Post, n = 3) {
  const cats = new Set(post.data.categories);
  const shared = (p: Post) => p.data.categories.filter((c) => cats.has(c)).length;
  return (await getPosts(postLang(post)))
    .filter((p) => p.id !== post.id)
    .sort((a, b) => shared(b) - shared(a) || +b.data.pubDate - +a.data.pubDate)
    .slice(0, n);
}
