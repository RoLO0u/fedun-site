import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { PostTableOfContents } from "@/components/postTableOfContents";
import { getPostById } from "@/lib/db/postActions";
import { getSiteUrl, SITE_NAME } from "@/lib/site";
import { MDXRemote } from "next-mdx-remote/rsc";
import {
  AlertCircleIcon,
  BookOpenIcon
} from "lucide-react";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeSlug from "rehype-slug";
import GithubSlugger from 'github-slugger';

const getCachedPost = cache((postId: string) => getPostById(postId));

function extractExcerpt(markdown: string, maxLength = 160): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_~>-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength - 1).trimEnd()}…`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ "post-id": string }>;
}): Promise<Metadata> {
  const postId = (await params)["post-id"];
  const post = await getCachedPost(postId);

  if (!post) {
    return {
      title: "Post Not Found",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const description = extractExcerpt(post.content) || `Read ${post.title} on ${SITE_NAME}.`;
  const canonicalPath = `/post/${encodeURIComponent(post.id)}`;

  return {
    title: post.title,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "article",
      title: post.title,
      description,
      url: canonicalPath,
      publishedTime: post.publishedAt?.toISOString(),
      modifiedTime: post.updatedAt?.toISOString(),
    },
    twitter: {
      card: "summary",
      title: post.title,
      description,
    },
  };
}

function getHeadings(source: string) {
  const slugger = new GithubSlugger();
  
  const headingLines = source.split('\n').filter((line) => {
    return line.match(/^#{1,3}\s/);
  });

  return headingLines.map((raw) => {
    const level = raw.match(/^#+/)?.[0].length! + 1;
    const text = raw
      .replace(/^#{1,3}\s/, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/[`*]/g, '')
      .trim();
    
    return { 
      text, 
      level, 
      id: slugger.slug(text) 
    };
  });
}

const mdxComponents = {
  Alert: (props: any) => <Alert className="w-fit my-1" {...props} />,
  AlertTitle,
  AlertDescription,
  Button,
  Popover,
  PopoverTrigger: (props: any) => <PopoverTrigger className="w-fit flex items-center gap-1 underline decoration-dashed" {...props} />,
  PopoverContent: (props: any) => <PopoverContent className="w-screen md:w-2xl" {...props} />,
  AlertCircleIcon: (props: any) => <AlertCircleIcon className="w-4 h-4 inline-block align-middle" {...props} />,
  BookOpenIcon: (props: any) => <BookOpenIcon className="w-4 h-4 inline-block align-middle" {...props} />,
  h1: (props: any) => <h1 tabIndex={-1} className="scroll-mt-8 text-3xl font-bold mt-3 mb-3 flex items-center gap-1 flex-wrap" {...props} />,
  h2: (props: any) => <h2 tabIndex={-1} className="scroll-mt-8 text-xl font-semibold mt-2 mb-1 flex items-center gap-1 flex-wrap" {...props} />,
  h3: (props: any) => <h3 tabIndex={-1} className="scroll-mt-8 text-lg font-semibold mt-2 mb-1 flex items-center gap-1 flex-wrap" {...props} />,
  p: (props: any) => <p className="not-first:mt-1 wrap-break-word" {...props} />,
  a: (props: any) => <a className="font-medium text-primary underline underline-offset-4" target="_blank" rel="noopener noreferrer" {...props} />,
};

const postPage = async ({
  params,
}: {
  params: Promise<{ "post-id": string }>;
}) => {
  const postId = (await params)["post-id"];
  const post = await getCachedPost(postId);

  if (!post) {
    notFound();
  }

  const headings = getHeadings(post.content);
  const siteUrl = getSiteUrl();
  const postUrl = `${siteUrl}/post/${encodeURIComponent(post.id)}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: extractExcerpt(post.content),
    datePublished: post.publishedAt?.toISOString(),
    dateModified: post.updatedAt?.toISOString(),
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": postUrl,
    },
    author: {
      "@type": "Person",
      name: "Roman Fedun",
      url: `${siteUrl}/contact`,
    },
    publisher: {
      "@type": "Person",
      name: SITE_NAME,
      url: siteUrl,
    },
  };

  const dateTime = {
    published: {
      year: post.publishedAt?.getFullYear(),
      month: post.publishedAt?.getMonth()! + 1,
      day: post.publishedAt?.getDate(),
      hours: post.publishedAt?.getHours(),
      minutes: post.publishedAt?.getMinutes(),
    },
    updated: {
      year: post.updatedAt?.getFullYear(),
      month: post.updatedAt?.getMonth()! + 1,
      day: post.updatedAt?.getDate(),
      hours: post.updatedAt?.getHours(),
      minutes: post.updatedAt?.getMinutes(),
    },
  };

  const formattedDateTime = {
    published: {
      year: dateTime.published.year,
      month: dateTime.published.month?.toString().padStart(2, '0'),
      day: dateTime.published.day?.toString().padStart(2, '0'),
      hours: dateTime.published.hours?.toString().padStart(2, '0'),
      minutes: dateTime.published.minutes?.toString().padStart(2, '0'),
    },
    updated: {
      year: dateTime.updated.year,
      month: dateTime.updated.month?.toString().padStart(2, '0'),
      day: dateTime.updated.day?.toString().padStart(2, '0'),
      hours: dateTime.updated.hours?.toString().padStart(2, '0'),
      minutes: dateTime.updated.minutes?.toString().padStart(2, '0'),
    },
  };

  return (
    <div className="py-10 px-4 flex flex-row gap-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <article className="flex grow min-w-0 w-full flex-col">
        <h1 className="text-5xl flex md:justify-center items-center font-extrabold mb-2">{post.title}</h1>
        <p className="text-muted-foreground text-sm flex md:justify-center items-center">
          Published on {formattedDateTime.published.day}.{formattedDateTime.published.month}.{formattedDateTime.published.year} at {formattedDateTime.published.hours}:{formattedDateTime.published.minutes}
        </p>
        <p className="text-muted-foreground text-sm flex md:justify-center items-center">
          Last updated on {formattedDateTime.updated.day}.{formattedDateTime.updated.month}.{formattedDateTime.updated.year} at {formattedDateTime.updated.hours}:{formattedDateTime.updated.minutes}
        </p>
        <MDXRemote 
          source={post.content} 
          components={mdxComponents}
          options={{
            mdxOptions: {
              rehypePlugins: [
                rehypeSlug,
                [rehypePrettyCode, {
                  theme: "github-dark",
                  keepBackground: true,
                }]
              ]
            }
          }}
        />
      </article>
      <PostTableOfContents headings={headings} />
    </div>
  );
}

export default postPage;