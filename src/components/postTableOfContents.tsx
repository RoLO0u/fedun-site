"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface TocHeading {
  id: string;
  text: string;
  level: number;
}

export function PostTableOfContents({ headings }: { headings: TocHeading[] }) {
  const navRef = useRef<HTMLElement | null>(null);
  const isPointerOverNavRef = useRef(false);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || headings.length === 0) return;

    const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a[data-toc-id]"));
    const linkById = new Map<string, HTMLAnchorElement>();
    for (const link of links) {
      const id = link.dataset.tocId;
      if (id) linkById.set(id, link);
    }

    const headingElements = headings
      .map((h) => document.getElementById(h.id))
      .filter((el): el is HTMLElement => el !== null);

    if (headingElements.length === 0) return;

    const supportsScrollTargetGroup =
      typeof CSS !== "undefined" && CSS.supports("scroll-target-group: auto");

    let lastScrolledId: string | null = null;
    let rafId: number | null = null;

    const keepLinkInView = (link: HTMLAnchorElement) => {
      if (isPointerOverNavRef.current) return;

      const id = link.dataset.tocId ?? null;
      if (id === lastScrolledId) return;
      lastScrolledId = id;

      const padding = 48;
      const linkTop = link.offsetTop;
      const linkBottom = linkTop + link.offsetHeight;
      const viewTop = nav.scrollTop;
      const viewBottom = viewTop + nav.clientHeight;

      if (linkTop < viewTop + padding || linkBottom > viewBottom - padding) {
        const targetTop = Math.max(0, linkTop - nav.clientHeight / 3);
        const prefersReducedMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;
        nav.scrollTo({
          top: targetTop,
          behavior: prefersReducedMotion ? "auto" : "smooth",
        });
      }
    };

    const findActiveHeadingIdByPosition = (): string | null => {
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4;
      if (atBottom) {
        return headingElements[headingElements.length - 1]?.id ?? null;
      }

      const offset = 120;
      let activeId = headingElements[0]?.id ?? null;
      for (const el of headingElements) {
        if (el.getBoundingClientRect().top <= offset) {
          activeId = el.id;
        } else {
          break;
        }
      }
      return activeId;
    };

    const syncToc = () => {
      rafId = null;

      if (supportsScrollTargetGroup) {
        let nativeCurrent: HTMLAnchorElement | null = null;
        try {
          nativeCurrent = nav.querySelector<HTMLAnchorElement>("a:target-current");
        } catch {
          nativeCurrent = null;
        }
        const fallbackId = nativeCurrent ? null : findActiveHeadingIdByPosition();
        const activeLink =
          nativeCurrent ?? (fallbackId ? linkById.get(fallbackId) ?? null : null);

        for (const link of links) {
          link.setAttribute("aria-current", link === activeLink ? "true" : "false");
        }
        if (activeLink) {
          keepLinkInView(activeLink);
        }
        return;
      }

      const activeId = findActiveHeadingIdByPosition();
      const activeLink = activeId ? linkById.get(activeId) ?? null : null;

      for (const link of links) {
        const isActive = link === activeLink;
        link.setAttribute("aria-current", isActive ? "true" : "false");
      }

      if (activeLink) {
        keepLinkInView(activeLink);
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncToc);
    };

    syncToc();

    window.addEventListener("scroll", scheduleSync, { passive: true });
    document.addEventListener("scrollend", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });

    let observer: IntersectionObserver | null = null;
    if (!supportsScrollTargetGroup) {
      observer = new IntersectionObserver(scheduleSync, {
        rootMargin: "-10% 0px -70% 0px",
        threshold: 0,
      });
      for (const el of headingElements) {
        observer.observe(el);
      }
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleSync);
      document.removeEventListener("scrollend", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      observer?.disconnect();
    };
  }, [headings]);

  return (
    <aside className="hidden lg:block w-64 shrink-0">
      <div className="sticky top-20 flex max-h-[calc(100dvh-6rem)] flex-col">
        <h4 className="mb-4 shrink-0 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          On this page
        </h4>
        <nav
          ref={navRef}
          aria-label="On this page"
          tabIndex={0}
          onPointerEnter={() => {
            isPointerOverNavRef.current = true;
          }}
          onPointerLeave={() => {
            isPointerOverNavRef.current = false;
          }}
          className="toc-nav relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain pr-2 pb-4 text-sm"
        >
          {headings.map((heading) => (
            <a
              key={heading.id}
              href={`#${heading.id}`}
              data-toc-id={heading.id}
              className={cn(
                "home-link shrink-0 text-muted-foreground transition-colors hover:text-foreground",
                heading.level === 3 && "ml-3",
                heading.level === 4 && "ml-6"
              )}
            >
              {heading.text}
            </a>
          ))}
        </nav>
      </div>
    </aside>
  );
}
