"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PwaInstallButton } from "@/components/pwa-install-button";
import { SiteAudioExperience } from "@/components/site-audio-experience";

type NavItem = {
  label: string;
  icon: string;
  href?: string;
  soon?: boolean;
};

type NavSection = {
  title: string;
  items: NavItem[];
  permission?: "studio" | "admin";
};

const sections: NavSection[] = [
  {
    title: "MAIN MENU",
    items: [
      { label: "Home", href: "/", icon: "⌂" },
  { label: "Watch Viewers Tube Player", href: "/watch", icon: "▶" },
      { label: "Viewers Tube Library", href: "/library", icon: "▦" },
      { label: "Explore", href: "/#discover", icon: "⌕" },
      { label: "Shorts", href: "/studio/shorts", icon: "▤" },
      { label: "Live", href: "/studio/live", icon: "◉" },
      { label: "External Video Categories", href: "/#trending", icon: "🌐" },
      { label: "Categories – Viewers Tube", href: "/#internal-categories", icon: "▦" },
      { label: "Trending", href: "/#trending", icon: "↗" },
    ],
  },
  {
    title: "YOUR LIBRARY",
    items: [
      { label: "My Bookmarks", href: "/bookmarks", icon: "▣" },
      {
        label: "Watch Later",
        href: "/bookmarks?collection=Watch%20later",
        icon: "◷",
      },
      { label: "Liked Videos", href: "/bookmarks?collection=Favorites", icon: "♡" },
      { label: "Collections", href: "/bookmarks", icon: "▧" },
      { label: "Watch History", href: "/history", icon: "◴" },
      { label: "Playlists", href: "/studio/playlists", icon: "☷" },
    ],
  },
  {
    title: "CREATOR STUDIO",
    permission: "studio",
    items: [
      { label: "Studio Dashboard", href: "/studio", icon: "▣" },
      { label: "Upload Videos", href: "/studio#studio-upload", icon: "↑" },
      { label: "Videos", href: "/studio/videos", icon: "▶" },
      { label: "Shorts", href: "/studio/shorts", icon: "▤" },
      { label: "Live", href: "/studio/live", icon: "◉" },
      { label: "Posts", href: "/studio/posts", icon: "▤" },
      { label: "Playlists", href: "/studio/playlists", icon: "☷" },
      { label: "Podcasts", href: "/studio/podcasts", icon: "♫" },
      { label: "Promotions", href: "/studio/promotions", icon: "✧" },
      { label: "Collaborations", href: "/studio/collaborations", icon: "♧" },
      { label: "Ideas", href: "/studio/ideas", icon: "✎" },
      { label: "My Content", href: "/studio/videos", icon: "▧" },
      { label: "Analytics", href: "/studio/analytics", icon: "▥" },
      { label: "Comments", href: "/studio/comments", icon: "☏" },
      { label: "Studio Settings", href: "/studio/settings", icon: "⚙" },
    ],
  },
  {
    title: "ACCOUNT & SUPPORT",
    items: [
      { label: "My Profile", href: "/account", icon: "◎" },
      { label: "Account Settings", href: "/account", icon: "⚙" },
      { label: "Notifications", href: "/notifications", icon: "♧" },
      { label: "Help & Support", href: "/contact", icon: "?" },
      { label: "About", href: "/about", icon: "ⓘ" },
      { label: "Creator Guidelines", href: "/creator-guidelines", icon: "▤" },
      { label: "Privacy Policy", href: "/privacy", icon: "◇" },
      { label: "Terms of Service", href: "/terms", icon: "▤" },
    ],
  },
  {
    title: "ADMINISTRATION",
    permission: "admin",
    items: [
      { label: "Admin Dashboard", href: "/admin", icon: "▦" },
      { label: "Creator Management", href: "/admin/creators", icon: "♙" },
      {
        label: "Creator Terminations",
        href: "/admin/creators/terminations",
        icon: "⊘",
      },
      { label: "Engineering", href: "/admin/engineering", icon: "⚙" },
      {
        label: "AI Command Centre",
        href: "/ai-command-centre",
        icon: "✧",
      },
      {
        label: "Admin Identity Recovery",
        href: "/admin/admin-identity-recovery",
        icon: "◇",
      },
    ],
  },
];

export function SiteNavigation() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const mobileNavTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileNavCloseRef = useRef<HTMLButtonElement>(null);
  const mobileNavPanelRef = useRef<HTMLDivElement>(null);
  const [permissions, setPermissions] = useState({
    authenticated: false,
    canViewStudio: false,
    canViewAdmin: false,
    loaded: false,
  });

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    fetch("/api/navigation", {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Permission request failed");
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setPermissions({
          authenticated: Boolean(data.authenticated),
          canViewStudio: Boolean(data.canViewStudio),
          canViewAdmin: Boolean(data.canViewAdmin),
          loaded: true,
        });
      })
      .catch(() => {
        if (active) {
          setPermissions({
            authenticated: false,
            canViewStudio: false,
            canViewAdmin: false,
            loaded: true,
          });
        }
      });

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    try {
      const restoreKey = "vt-sidebar-expanded-restore-v1";
      const restored = localStorage.getItem(restoreKey);

      if (restored !== "true") {
        localStorage.setItem("vt-sidebar-collapsed", "false");
        localStorage.setItem(restoreKey, "true");
        window.requestAnimationFrame(() => setCollapsed(false));
        return;
      }

      const saved = localStorage.getItem("vt-sidebar-collapsed");
      if (saved !== null) {
        window.requestAnimationFrame(() => {
          setCollapsed(saved === "true");
        });
      }
    } catch {
      window.requestAnimationFrame(() => setCollapsed(false));
    }
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--vt-sidebar-width",
      collapsed ? "76px" : "260px"
    );
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;

    const panel = mobileNavPanelRef.current;
    const trigger = mobileNavTriggerRef.current;
    const focusableSelector =
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

    const focusFirst = () => {
      const target =
        mobileNavCloseRef.current ??
        panel?.querySelector<HTMLElement>(focusableSelector);
      target?.focus();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" ||
        event.key === "BrowserBack" ||
        event.key === "GoBack" ||
        event.key === "Back"
      ) {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }

      if (event.key !== "Tab" || !panel) return;

      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(focusableSelector)
      ).filter((element) => element.getAttribute("aria-disabled") !== "true");

      if (!items.length) {
        event.preventDefault();
        return;
      }

      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(focusFirst);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      if (trigger?.isConnected) {
        trigger.focus();
      }
    };
  }, [mobileOpen]);

  function toggleCollapsed() {
    setCollapsed((previous) => {
      const next = !previous;
      try {
        localStorage.setItem("vt-sidebar-collapsed", String(next));
      } catch {
        // Sidebar still works without local storage.
      }
      return next;
    });
  }

  const visibleSections = sections.filter((section) => {
    if (!section.permission) return true;
    if (!permissions.loaded) return false;
    if (section.permission === "studio") return permissions.canViewStudio;
    if (section.permission === "admin") return permissions.canViewAdmin;
    return false;
  });

  function isActive(item: NavItem) {
    if (!item.href || item.soon) return false;

    // Studio navigation uses exact section routes. Keep Live selected on
    // its nested Agent Control page, without marking every Studio link active.
    if (item.href.startsWith("/studio")) {
      if (item.label === "Upload Videos") return false;

      const studioPathByLabel: Record<string, string> = {
        "Studio Dashboard": "/studio",
        "Videos": "/studio/videos",
        "My Content": "/studio/videos",
        "Shorts": "/studio/shorts",
        "Live": "/studio/live",
        "Posts": "/studio/posts",
        "Playlists": "/studio/playlists",
        "Podcasts": "/studio/podcasts",
        "Promotions": "/studio/promotions",
        "Collaborations": "/studio/collaborations",
        "Ideas": "/studio/ideas",
        "Analytics": "/studio/analytics",
        "Comments": "/studio/comments",
        "Studio Settings": "/studio/settings",
      };

      const target = studioPathByLabel[item.label];
      if (target) {
        if (target === "/studio/live" && pathname.startsWith("/studio/live/")) {
          return true;
        }
        return pathname === target;
      }
    }

    const [hrefPathAndHash, query] = item.href.split("?");
    const hrefPath = hrefPathAndHash.split("#")[0];
    if (pathname !== hrefPath &&
        !(hrefPath !== "/" && pathname.startsWith(hrefPath + "/"))) {
      return false;
    }

    if (pathname === "/studio" && searchParams.has("tab") && item.label === "Studio Dashboard") return false;

    if (query) {
      const expected = new URLSearchParams(query);
      return Array.from(expected.entries()).every(
        ([key, value]) => searchParams.get(key) === value
      );
    }

    if (pathname === "/bookmarks" &&
        searchParams.has("collection") &&
        item.label === "My Bookmarks") {
      return false;
    }

    return true;
  }

  function renderNavigation(isMobile = false) {
    const isCollapsed = isMobile ? false : collapsed;

    return (
      <nav
        aria-label="Main navigation"
        className={`vt-sidebar flex h-full flex-col border-r border-white/10 bg-[#0b1020] text-slate-200 ${
          isMobile ? "w-full" : isCollapsed ? "w-[76px]" : "w-[260px]"
        } transition-[width] duration-300`}
      >
        <div className="vt-sidebar-head flex h-[72px] shrink-0 items-center justify-between border-b border-white/10 px-4">
          <Link href="/" onClick={() => setMobileOpen(false)}
            className="vt-sidebar-brand whitespace-nowrap font-black tracking-wide text-white">
            {isCollapsed ? (
              <span className="text-cyan-400">VT</span>
            ) : (
              <>
                <span className="text-cyan-400">VIEWERS</span> TUBE
              </>
            )}
          </Link>

          {!isMobile && (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden rounded-xl border border-white/10 px-3 py-2 hover:bg-white/10 lg:block"
            >
              {collapsed ? "→" : "←"}
            </button>
          )}
        </div>

        <div className="vt-sidebar-scroll min-h-0 flex-1 space-y-5 overflow-y-auto p-3 pt-5">
          {visibleSections.map((section) => (
            <section key={section.title}>
              {!isCollapsed && (
                <p className="vt-sidebar-section-title mb-2 px-3 text-[10px] font-bold uppercase tracking-[.2em] text-slate-500">{section.title}</p>
              )}

              <div className="space-y-1">
                {section.items.map((item) => {
                  const active = isActive(item);
                  const content = (
                    <>
                      <span className="vt-sidebar-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-lg">
                        {item.icon}
                      </span>
                      {!isCollapsed && (
                        <>
                          <span className="min-w-0 flex-1 text-sm font-semibold">
                            {item.label}
                          </span>
                          {item.soon && (
                            <span className="rounded-md border border-amber-400/20 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                              SOON
                            </span>
                          )}
                        </>
                      )}
                    </>
                  );

                  const className = `vt-sidebar-link group flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left transition-colors ${
                    active
                      ? "border border-cyan-400/20 bg-cyan-400/10 text-cyan-300 shadow-[inset_3px_0_0_#22d3ee]"
                      : item.soon
                        ? "cursor-not-allowed text-slate-600"
                        : "text-slate-400 hover:bg-white/[0.07] hover:text-white"
                  }`;

                  if (item.soon || !item.href) {
                    return (
                      <div
                        key={item.label}
                        aria-disabled="true"
                        title={isCollapsed ? `${item.label} — Coming soon` : "Coming soon"}
                        className={className}
                      >
                        {content}
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      title={isCollapsed ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={className}
                    >
                      {content}
                    </Link>
                  );
                })}
              </div>
              {section.title === "ACCOUNT & SUPPORT" && (
                <div className="space-y-2 border-t border-white/10 pt-4">
                  <PwaInstallButton compact={isCollapsed} />
                  <SiteAudioExperience compact={isCollapsed} />
                </div>
              )}
            </section>
          ))}
        </div>

        <div className="vt-sidebar-footer shrink-0 border-t border-white/10 p-4">
          {!isCollapsed && (
            <p className="text-[10px] font-medium tracking-wide text-slate-500">
              WATCH · CREATE · SHARE
            </p>
          )}
        </div>
      </nav>
    );
  }

  return (
    <>
      <button
        ref={mobileNavTriggerRef}
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Open navigation"
        aria-expanded={mobileOpen}
        className="vt-mobile-nav-trigger fixed left-3 top-3 z-[80] flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#0b1020] text-xl text-white shadow-xl lg:hidden"
      >
        ☰
      </button>

      <aside
        className="fixed inset-y-0 left-0 z-40 hidden lg:block"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          bottom: 0,
          zIndex: 1000,
          width: collapsed ? 76 : 260,
        }}
      >
        {renderNavigation()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-[90] lg:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />
          <div ref={mobileNavPanelRef} className="relative h-full w-[min(310px,88vw)] animate-[vtSlideIn_.22s_ease-out]">
            <button
              ref={mobileNavCloseRef}
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 z-10 rounded-lg bg-white/10 px-3 py-2 text-white"
            >
              ✕
            </button>
            {renderNavigation(true)}
          </div>
        </div>
      )}

      <style jsx global>{`
        @keyframes vtSlideIn {
          from { transform: translateX(-100%); opacity: .6; }
          to { transform: translateX(0); opacity: 1; }
        }

        .vt-sidebar-scroll {
          scrollbar-width: thin;
          scrollbar-color: rgba(148,163,184,.3) transparent;
        }

        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after {
            scroll-behavior: auto !important;
            animation-duration: .01ms !important;
            transition-duration: .01ms !important;
          }
        }
      `}</style>
    </>
  );
}
