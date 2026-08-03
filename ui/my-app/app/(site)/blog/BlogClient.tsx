"use client";

import Link from "next/link";
import ContentShell from "@/components/ContentShell";
import { listPosts } from "@/lib/blog-posts";
import { useLanguage } from "@/lib/i18n/context";
import { t, type Lang } from "@/lib/i18n/register";

function catLabel(lang: Lang, cat: string) {
  if (cat === "news") return t(lang, "blog.catNews");
  if (cat === "product") return t(lang, "blog.catProduct");
  return t(lang, "blog.catMarket");
}

export default function BlogClient() {
  const { lang } = useLanguage();
  const posts = listPosts();

  return (
    <ContentShell
      eyebrow={`CELORAX · ${t(lang, "nav.blog")}`}
      title={t(lang, "blog.headline")}
      subtitle={t(lang, "blog.sub")}
    >
      <ul className="space-y-0 divide-y divide-white/[0.07] border border-white/[0.07]">
        {posts.map((post) => (
          <li key={post.slug}>
            <Link
              href={`/blog/${post.slug}`}
              className="block px-5 py-5 transition hover:bg-white/[0.02]"
            >
              <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wider text-zinc-500">
                <span className="text-brand-400">{catLabel(lang, post.category)}</span>
                <span>·</span>
                <time dateTime={post.publishedAt}>{post.publishedAt}</time>
              </div>
              <h2 className="mt-2 text-[16px] font-semibold text-white">
                {post.title[lang] ?? post.title.en}
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-500">
                {post.excerpt[lang] ?? post.excerpt.en}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </ContentShell>
  );
}
