"use client";

import Link from "next/link";
import ContentShell from "@/components/ContentShell";
import { blogParagraphs, blogText, getPost } from "@/lib/blog-posts";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function BlogPostClient({ slug }: { slug: string }) {
  const { lang } = useLanguage();
  const post = getPost(slug);

  if (!post) {
    return (
      <ContentShell title={t(lang, "blog.notFound")}>
        <Link href="/blog" className="text-brand-400 hover:underline">
          {t(lang, "blog.back")}
        </Link>
      </ContentShell>
    );
  }

  const title = blogText(post.title, lang);
  const paragraphs = blogParagraphs(post.body, lang);

  return (
    <ContentShell
      eyebrow={post.publishedAt}
      title={title}
      subtitle={blogText(post.excerpt, lang)}
    >
      <article className="space-y-4 text-[15px] leading-relaxed text-zinc-400">
        {paragraphs.map((p) => (
          <p key={p.slice(0, 24)}>{p}</p>
        ))}
      </article>
      <Link
        href="/blog"
        className="mt-10 inline-block text-[13px] font-semibold text-brand-400 hover:underline"
      >
        ← {t(lang, "blog.back")}
      </Link>
    </ContentShell>
  );
}
