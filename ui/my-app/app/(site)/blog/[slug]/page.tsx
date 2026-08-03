import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BLOG_POSTS, getPost } from "@/lib/blog-posts";
import BlogPostClient from "./BlogPostClient";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return BLOG_POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) return { title: "Post — CELORAX" };
  return {
    title: `${post.title.en} — CELORAX`,
    description: post.excerpt.en,
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  if (!getPost(slug)) notFound();

  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <BlogPostClient slug={slug} />
    </main>
  );
}
