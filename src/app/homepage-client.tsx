"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import NativeVideoCarousel from "@/app/components/native-video-carousel";
import dynamic from "next/dynamic";

const NativeVideoPlayer = dynamic(
  () => import("@/app/watch/native-video-player").then((module) => module.NativeVideoPlayer),
  {
    ssr: false,
    loading: () => <div className="home-inline-player-empty">Loading video player…</div>,
  }
);
import { WatchPageActions } from "@/app/watch/watch-page-actions";
import { WatchInteractions } from "@/app/watch/watch-interactions";
import PublicPodcastsSection from "@/app/components/public-podcasts-section";
import PublicPostsSection from "@/app/components/public-posts-section";
import { HomepageInstallLink } from "@/components/homepage-install-link";

type Video = {
  id: string;
  title: string;
  creator: string;
  thumbnail: string;
  published: string;
  description: string;
  url: string;
  provider: string;
};

type ExternalVideoSelection = Pick<Video, "id" | "title" | "creator" | "provider">;

function providerEmbedUrl(video: ExternalVideoSelection) {
  const id = encodeURIComponent(video.id);
  switch (video.provider.toLowerCase()) {
    case "youtube":
      return `https://www.youtube-nocookie.com/embed/${id}`;
    case "vimeo":
      return `https://player.vimeo.com/video/${id}`;
    case "dailymotion":
      return null;
    default:
      return null;
  }
}

function watchHref(v: Video) {
  const params = new URLSearchParams({
    provider: v.provider,
    id: v.id,
    title: v.title,
    creator: v.creator
  });
  return `/watch?${params.toString()}`;
}

const categoryDirectory = [
  {
    name: "Music",
    subcategories: [
      "Bollywood Songs", "Hollywood Songs", "English Songs",
      "Punjabi Songs", "Urdu Songs", "Hindi Songs",
      "Islamic Nasheeds", "Qawwali", "Classical Music",
      "Instrumental Music", "Remix & DJ", "Live Concerts",
      "Old Songs", "Latest Songs"
    ]
  },
  {
    name: "Movies",
    subcategories: [
      "Bollywood Movies Full", "Hollywood Movies Full",
      "South Indian Movies", "Punjabi Movies",
      "Urdu Movies", "Hindi Movies", "English Movies",
      "Action Movies", "Comedy Movies", "Romance Movies",
      "Thriller & Mystery Movies", "Horror Movies",
      "Animated Movies", "Classic Movies", "Short Films"
    ]
  },
  { name: "For you", subcategories: [] },
  {
    name: "Technology",
    subcategories: [
      "Artificial Intelligence", "Computers & Laptops",
      "Mobile Phones", "Software & Apps", "Programming & Coding",
      "Cybersecurity", "Science & Innovation", "Gadgets & Reviews"
    ]
  },
  {
    name: "Gaming",
    subcategories: [
      "Mobile Gaming", "PC Gaming", "PlayStation", "Xbox",
      "Game Reviews", "Gaming Tutorials", "Esports", "Live Gameplay"
    ]
  },
  {
    name: "Education",
    subcategories: [
      "Online Courses", "School Education", "University Education",
      "English Learning", "Mathematics", "Science", "History",
      "Career Guidance", "Professional Skills", "Exam Preparation"
    ]
  },
  {
    name: "Islamic",
    subcategories: [
      "Quran Recitation", "Quran Translation", "Tafseer", "Hadith",
      "Islamic Lectures", "Seerah", "Islamic History", "Naats",
      "Nasheeds", "Ramadan", "Hajj & Umrah",
      "Islamic Questions & Answers"
    ]
  },
  {
    name: "News",
    subcategories: [
      "Pakistan News", "International News", "Breaking News",
      "Politics", "Business & Economy", "Technology News",
      "Sports News", "Science News", "Weather", "Current Affairs"
    ]
  },
  {
    name: "Kids & Children",
    subcategories: [
      "Cartoons", "Nursery Rhymes", "Kids Songs", "ABC & Numbers",
      "Educational Videos for Kids", "Moral Stories",
      "Islamic Stories for Kids", "Science for Kids",
      "Drawing & Coloring", "Family-Friendly Videos"
    ]
  },
  {
    name: "Documentary",
    subcategories: [
      "Nature & Wildlife", "History Documentaries",
      "Science Documentaries", "Space", "Biography",
      "World Cultures", "Technology Documentaries",
      "True Stories", "Environment"
    ]
  },
  {
    name: "Travel",
    subcategories: [
      "Pakistan Tourism", "International Tourism", "City Tours",
      "Beaches & Islands", "Mountains", "Hotels & Resorts",
      "Food Travel", "Travel Vlogs", "Budget Travel", "Adventure Travel"
    ]
  },
  {
    name: "Road Maps & Navigation",
    subcategories: [
      "Pakistan Road Maps", "International Road Maps",
      "Google Maps Tutorials", "Driving Directions",
      "Highways & Motorways", "Traffic Updates", "Road Trips",
      "Public Transport Routes", "Geography & Maps"
    ]
  },
  {
    name: "Health & Wellness",
    subcategories: [
      "General Health Education", "Fitness & Exercise",
      "Nutrition & Diet", "Mental Wellbeing", "First Aid Education",
      "Medical Awareness", "Healthy Lifestyle", "Yoga & Meditation",
      "Public Health"
    ]
  },
  {
    name: "Creativity",
    subcategories: [
      "Photography", "Video Editing", "Graphic Design", "Animation",
      "Digital Art", "DIY & Crafts", "Architecture & Design",
      "Writing & Storytelling"
    ]
  },
  {
    name: "Sex Education",
    subcategories: [
      "Reproductive Health", "Puberty Education", "Human Biology",
      "Relationship Education", "Consent & Personal Safety",
      "Family Planning", "Sexual Health Awareness",
      "Medical Questions & Answers"
    ]
  }
] as const;
const providers = ["All platforms","YouTube","Vimeo","Dailymotion"];
const countries = ["Worldwide","USA","UK","France","Japan","Korea"];
const languages = ["All languages","English","French","Arabic"];

const profileGroups = [
  {
    title: "Professional Profiles",
    subtitle: "Professional work, portfolios and creative communities",
    links: [
      ["LinkedIn","https://www.linkedin.com/in/adnan-sajjad-b48567262/"],
      ["GitHub","https://github.com/AdnanSajjad786"],
      ["GitHub Portfolio","https://adnansajjad786.github.io/portfolio-website/"],
      ["GitHub Wiki","https://github.com/AdnanSajjad786/portfolio-website/wiki"],
      ["Google Developer Profile","https://developers.google.com/profile/u/adnan-sajjad"],
      ["Behance","https://www.behance.net/adnansajjad2"],
      ["Dribbble","https://dribbble.com/Adnansajjad786"],
      ["Xing","https://www.xing.com/profile/Adnan_Sajjad/web_profiles"],
      ["SlideShare","https://www.slideshare.net/AdnanSajjad13"],
      ["Flickr","https://www.flickr.com/photos/204864725@N02/"]
    ]
  },
  {
    title: "Websites & Digital Cards",
    subtitle: "Websites, portfolios, online identity and CV",
    links: [
      ["Gravatar","https://gravatar.com/adnansajjadnew786"],
      ["Digital Business Card","https://tinyurl.com/Adnan-sajjad"],
      ["Linktree","https://linktr.ee/adnansajjad786"],
      ["Campsite.bio","https://campsite.bio/adnansajjad"],
      ["Google Sites","https://sites.google.com/view/adnan-sajjad"],
      ["WordPress","https://adnansajjad786.wordpress.com"],
      ["Blogger Profile","https://www.blogger.com/profile/09356015196666368292"],
      ["Cloudflare Pages Portfolio","https://portfolio-website-hjo.pages.dev/"],
      ["Netlify Portfolio","https://profound-piroshki-d24591.netlify.app/"],
      ["Vercel Portfolio","https://portfolio-website-m27l.vercel.app/"],
      ["Firebase Portfolio","https://adnan-sajjad-portfolio-website.web.app/"],
      ["Published Google CV","https://docs.google.com/document/d/e/2PACX-1vRZw2jm6GjlQ6RUYIcyvSd1R0y_87sz4yT2sl_cIC7ZgD7I4yeo_MnrNiKew8wj2xbMiS3Mz5fKwUfg/pub"]
    ]
  },
  {
    title: "Social Media & Video",
    subtitle: "Follow, connect and watch across social platforms",
    links: [
      ["Facebook Profile","https://www.facebook.com/profile.php?id=61580769429465"],
      ["Facebook Page","https://www.facebook.com/profile.php?id=61563646817562"],
      ["MeWe","https://mewe.com/adnan_sajjad"],
      ["X","https://x.com/AdnanSajjadnew"],
      ["Instagram","https://www.instagram.com/adnansajjad786"],
      ["Threads","https://www.threads.com/@adnansajjad786"],
      ["TikTok","https://www.tiktok.com/@adnan.sajjad.addy"],
      ["YouTube","https://www.youtube.com/@adnansajjad786"],
      ["Dailymotion","https://www.dailymotion.com/user/adnansajjad786"],
      ["Pinterest","https://www.pinterest.com/adnansajjadnew786"],
      ["Snapchat","https://www.snapchat.com/add/adnansajjadkhi"],
      ["Twitch","https://www.twitch.tv/adnansajjad"]
    ]
  },
  {
    title: "Contact, Meetings & Services",
    subtitle: "Appointments, communication and service links",
    links: [
      ["ERPNext Contact Page · Private network","https://adnan-hp-elitebook-folio-9480m.tail1d44e6.ts.net/contact"],
      ["Calendly Appointment","https://calendly.com/adnansajjadnew786/adnan-sajjad"],
      ["Google Meet","https://meet.google.com/dge-ytjp-zdo?pli=1"],
      ["Microsoft Teams","https://teams.live.com/l/invite/FEAwzpFsG45z8GyIwM?v=g1"],
      ["Skype","https://join.skype.com/IVr202tWLh3t"],
      ["Zoom Profile","https://us05web.zoom.us/profile"],
      ["Join Zoom Meeting","https://us05web.zoom.us/j/3565627499"]
    ]
  },
  {
    title: "Email Contacts",
    subtitle: "Choose an email address to start a message",
    links: [
      ["Gmail · Primary","mailto:adnansajjadnew786@gmail.com"],
      ["Gmail · 2025","mailto:adnansajjad786new2025@gmail.com"],
      ["Gmail · 2026","mailto:adnansajjad786new2026@gmail.com"],
      ["Gmail · Contact","mailto:02136940190adnan@gmail.com"],
      ["Yahoo Mail","mailto:adnansajjad786new@yahoo.com"],
      ["Hotmail","mailto:adnansajjad786new@hotmail.com"],
      ["Outlook","mailto:adnansajjadnew786@outlook.com"],
      ["Proton Mail","mailto:adnansajjad786new@proton.me"],
      ["Proton Mail · Contact","mailto:02136940190adnan@proton.me"]
    ]
  }
];


type SearchSuggestionsProps = {
  visible: boolean;
  query: string;
  suggestions: string[];
  onChoose: (value: string) => void;
};

function SearchSuggestions({ visible, query, suggestions, onChoose }: SearchSuggestionsProps) {
  if (!visible) return null;
  return (
    <div className="search-suggestions">
      <div className="suggestions-heading">
        {query.trim() ? "SUGGESTED SEARCHES" : "POPULAR SEARCHES"}
      </div>
      {suggestions.map((item) => (
        <button type="button" key={item}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChoose(item)}>
          <span>⌕</span>{item}
        </button>
      ))}
    </div>
  );
}

export default function Home() {
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [accountRole, setAccountRole] = useState<{ userId: string; role: string | null } | null>(null);
  const currentAccountRole =
    accountRole && accountRole.userId === session?.user?.id ? accountRole.role : null;
  const creatorAction = sessionPending
    ? { href: "/login", label: "Checking account…" }
    : !session
      ? { href: "/signup?type=CREATOR", label: "Start creating ↗" }
      : currentAccountRole === "ADMIN"
        ? { href: "/admin", label: "Open Admin Dashboard ↗" }
        : currentAccountRole === "CREATOR"
          ? { href: "/studio", label: "Open Creator Studio ↗" }
          : currentAccountRole === "VIEWER"
            ? { href: "/account", label: "Continue Creator application ↗" }
            : { href: "/account", label: "Open your account ↗" };
  const [nativeVideos, setNativeVideos] = useState<Array<{
    id: string; title: string; creator: string; thumbnail?: string | null;
    description?: string | null; commentsEnabled: boolean; ownerType?: string; provider: string;
  }>>([]);
  const [nativeLoading, setNativeLoading] = useState(true);
  const [nativeError, setNativeError] = useState("");
  const [nativeRetry, setNativeRetry] = useState(0);
  const [selectedNativeVideoId, setSelectedNativeVideoId] = useState("");
  const [selectedExternalVideo, setSelectedExternalVideo] = useState<ExternalVideoSelection | null>(null);

  function selectExternalVideo(video: ExternalVideoSelection) {
    setSelectedExternalVideo(video);

    if (video.provider.toLowerCase() === "dailymotion") {
      window.open(
        `https://www.dailymotion.com/video/${encodeURIComponent(video.id)}`,
        "_blank",
        "noopener,noreferrer"
      );
    }
  }
  const selectedNativeVideo = nativeVideos.find(video => video.id === selectedNativeVideoId)
    ?? nativeVideos[0]
    ?? null;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20000);

    async function loadNativeLibrary() {
      setNativeLoading(true);
      setNativeError("");
      try {
        const response = await fetch("/api/videos/library", {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            `Native library request failed: HTTP ${response.status}` +
            (typeof data?.error === "string" ? ` — ${data.error}` : "")
          );
        }
        if (!Array.isArray(data?.items)) {
          throw new Error("Native library response was successful but contained no valid items array.");
        }
        if (active) {
          setNativeVideos(data.items);
          setSelectedNativeVideoId(current =>
            data.items.some((video: { id: string }) => video.id === current)
              ? current
              : (data.items[0]?.id ?? "")
          );
        }
      } catch (error) {
        if (active) {
          const message = timedOut
            ? "Video library loading timed out. Please try again."
            : error instanceof Error ? error.message : "Video library could not load.";
          setNativeError(message);
          console.error("Native library could not load:", message);
        }
      } finally {
        clearTimeout(timeout);
        if (active) setNativeLoading(false);
      }
    }

    void loadNativeLibrary();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [nativeRetry]);


  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    const controller = new AbortController();

    fetch("/api/account-role", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load account role");
        return response.json();
      })
      .then((data) => {
        const role = ["ADMIN", "CREATOR", "VIEWER"].includes(data.role)
          ? data.role
          : null;
        setAccountRole({ userId, role });
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          console.error("Account role lookup failed");
        }
      });

    return () => controller.abort();
  }, [session?.user?.id]);
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [searchVersion, setSearchVersion] = useState(0);
  const [showSearchSuggestions, setShowSearchSuggestions] = useState(false);

  function submitSearch(value: string = query) {
    setSubmittedQuery(value.trim());
    setSearchEnabled(true);
    setSearchVersion(current => current + 1);
    setShowSearchSuggestions(false);
  }

  const popularSearches = [
    "Hollywood latest movies",
    "Hollywood movie trailers",
    "Latest Bollywood movies",
    "Indian songs",
    "Latest Hindi songs",
    "Punjabi songs",
    "Pakistani dramas",
    "Pakistani songs",
    "K-pop music videos",
    "Latest music videos",
    "Cricket highlights",
    "Football highlights",
    "Gaming highlights",
    "Technology reviews",
    "AI news and tutorials",
    "Educational documentaries",
    "Travel videos around the world",
    "Funny videos",
    "Latest movie trailers"
  ];

  const searchSuggestions = query.trim()
    ? popularSearches
        .filter(item => item.toLowerCase().includes(query.trim().toLowerCase()))
        .slice(0, 7)
    : popularSearches.slice(0, 7);

  const visibleSuggestions = query.trim() && searchSuggestions.length === 0
    ? [
        `${query.trim()} latest videos`,
        `${query.trim()} songs`,
        `${query.trim()} trailers`,
        `${query.trim()} highlights`
      ]
    : searchSuggestions;

  function chooseSearchSuggestion(value: string) {
    setQuery(value);
    submitSearch(value);
  }

  const [category, setCategory] = useState("Music");
  const [expandedCategory, setExpandedCategory] = useState("");
  const [provider, setProvider] = useState("All platforms");
  const [country, setCountry] = useState("Worldwide");
  const [language, setLanguage] = useState("All languages");

  function selectCategory(value: string) {
    setCategory(value);
    setSubmittedQuery(query.trim());
    setSearchEnabled(true);
    setSearchVersion(current => current + 1);
    setShowSearchSuggestions(false);
  }
  const [translated, setTranslated] = useState(false);
  const [translatedTitles, setTranslatedTitles] = useState<Record<string, string>>({});
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [adultGateOpen, setAdultGateOpen] = useState(false);
  const [myChannel, setMyChannel] = useState<{title:string;thumbnail:string;url:string} | null>(null);
  const [myVideos, setMyVideos] = useState<Video[]>([]);
  const [myChannelLoading, setMyChannelLoading] = useState(true);
  const [myChannelError, setMyChannelError] = useState("");
  const [myChannelRetry, setMyChannelRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20000);

    async function loadMyChannel() {
      setMyChannelLoading(true);
      setMyChannelError("");
      try {
        const response = await fetch("/api/founder-channel", { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load your channel.");
        if (!Array.isArray(data.items)) throw new Error("The channel response was invalid.");
        if (active) {
          setMyChannel(data.channel || null);
          setMyVideos(data.items);
        }
      } catch (err) {
        if (active) {
          setMyChannelError(timedOut
            ? "Channel loading timed out. Please try again."
            : err instanceof Error ? err.message : "Could not load your channel.");
        }
      } finally {
        clearTimeout(timeout);
        if (active) setMyChannelLoading(false);
      }
    }

    void loadMyChannel();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [myChannelRetry]);

  useEffect(() => {
    if (!searchEnabled) return;

    const controller = new AbortController();
    let active = true;
    let timedOut = false;
    let requestTimeout: ReturnType<typeof setTimeout> | undefined;

    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");

      const params = new URLSearchParams({
        q: submittedQuery,
        category: category === "For you" ? "" : category,
        country: country === "Worldwide" ? "" : country,
        language: language === "All languages" ? "" : language,
        provider
      });

      requestTimeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 20000);

      try {
        const response = await fetch(`/api/search?${params.toString()}`, {
          signal: controller.signal
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Search failed.");
        if (active) {
          setVideos(Array.isArray(data.items) ? data.items : []);
        }
      } catch (err) {
        if (active && (timedOut || !(err instanceof Error && err.name === "AbortError"))) {
          setError(
            timedOut
              ? "Search took too long. Please try again."
              : err instanceof Error ? err.message : "Search failed. Please try again."
          );
          setVideos([]);
        }
      } finally {
        if (active) setLoading(false);
        if (requestTimeout) clearTimeout(requestTimeout);
      }
    }, 500);

    return () => {
      active = false;
      clearTimeout(timer);
      if (requestTimeout) clearTimeout(requestTimeout);
      controller.abort();
    };
  }, [searchEnabled, submittedQuery, searchVersion, category, provider, country, language]);


  useEffect(() => {
    if (!translated || videos.length === 0) return;
    const controller = new AbortController();
    const targetLanguages: Record<string, string> = {
      English: "en", French: "fr", Arabic: "ar"
    };

    async function translateTitles() {
      try {
        const response = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            targetLanguage: targetLanguages[language] || "en",
            items: videos.map(v => ({ id: v.id, text: v.title }))
          })
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted) setTranslatedTitles(data.translations || {});
      } catch (err) {
        if (err instanceof Error && err.name !== "AbortError")
          console.error("Title translation failed:", err.message);
      }
    }
    translateTitles();
    return () => controller.abort();
  }, [translated, videos, language]);

  return (
    <main className="site-shell vt-cinematic-home">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-symbol">V</span><span>VIEWERS<span className="brand-accent">TUBE</span><small>WATCH · CREATE · SHARE</small></span></a>
        <nav className="main-nav"><a className="active" href="#discover">Discover</a><a href="#trending">Trending</a><a href="#creators">Creators</a><a href="/creator-guidelines">Creator Guidelines</a><Link href="/studio">Studio</Link>{session && (currentAccountRole === "ADMIN" || currentAccountRole === "CREATOR") && <a href="/repair-centre">Repair Centre</a>}</nav>
        <div className="top-actions">
          
          {sessionPending ? (
            <span className="signin" aria-live="polite">Checking...</span>
          ) : session ? (
            <>
              <a className="signin flex items-center gap-2" href="/account">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-slate-800 text-xs font-bold text-cyan-200">
                  {session.user.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={session.user.image} alt="" className="h-full w-full object-cover" />
                  ) : (session.user.name || "A").trim().split(/\\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                </span>
                <span className="flex flex-col leading-tight">
                  <span>{session.user.name || "My account"}</span>
                  {currentAccountRole && (
                    <span className="text-[10px] font-bold tracking-wider text-emerald-300">
                      {currentAccountRole}
                    </span>
                  )}
                </span>
              </a>
              <a className="join-button" href="/account">My account ↗</a>
            </>
          ) : (
            <>
              <a className="signin" href="/login">Sign in</a>
              <a className="join-button" href="/signup">Join free ↗</a>
            </>
          )}
        </div>
      </header>

      <nav className="environment-links" aria-label="Viewers Tube environments">
        <span className="environment-links-label">ENVIRONMENTS</span>
        <a href="http://localhost:3001" target="_blank" rel="noopener noreferrer">
          <span className="environment-status environment-status-local" />
          Local development
        </a>
        <a href="http://localhost:8787" target="_blank" rel="noopener noreferrer">
          <span className="environment-status environment-status-preview" />
          Cloudflare preview
        </a>
        <a href="https://web.adnansajjadnew786.workers.dev/" target="_blank" rel="noopener noreferrer">
          <span className="environment-status environment-status-live" />
          Live production
        </a>
      </nav>

      <div className="mx-auto w-full max-w-7xl px-4 pt-3 sm:px-6">
        <HomepageInstallLink />
      </div>



      <section className="hero" id="discover">
        <div className="hero-glow glow-a"/>
        <div className="hero-copy">
          <div className="eyebrow"><span className="live-dot"/> ONE WORLD. EVERY VIDEO.</div>
          <h1>Every story.<br/>Everywhere.<br/><span>One place.</span></h1>
          <p className="hero-description">Discover videos from around the world. Explore different platforms, languages and cultures through one unified experience.</p>
          <div className="hero-actions"><a className="join-button large" href="#trending">Explore videos ↗</a><a className="text-link" href="#creators">I&apos;m a creator →</a></div>
          <div className="hero-proof"><span className="proof-icon">◎</span> Discover content across video platforms</div>
        </div>
        <div className="hero-art">
          <div className="orbit orbit-one"/><div className="orbit orbit-two"/>
          <div className="hero-frame">
            <div className="frame-top"><span>VT / GLOBAL DISCOVERY <span className="tv-owner-name">· ADNAN SAJJAD</span></span><span className="quality">ULTRA HD</span></div>
            <div className="tv-display-row">
              <div className="tv-speaker tv-speaker-left"><span/><span/><span/><span/><span/><i/></div>
              <div className="hero-landscape">
                <div className="tv-world-globe"><div className="tv-world-map"></div><div className="tv-world-orbit"></div></div>
                <div className="tv-screen-glare"/>
                <div className="tv-screen-stars"><i/><i/><i/><i/><i/><i/><i/><i/></div>
                <div className="tv-brand-intro">
                  <div className="tv-opening-line"><span className="tv-opening-not">NOT </span><span className="tv-word-i">I</span><span className="tv-opening-not">. NOT </span><span className="tv-word-you">YOU</span><span className="tv-opening-not">.</span></div>
                  <div className="tv-we-logo"><span>V</span><i>=</i><strong>WE.</strong></div>
                  <div className="tv-brand-title">VIEWERS <span>TUBE.</span></div>
                  <div className="tv-brand-tagline">ONE WORLD. EVERY VOICE. EVERY STORY.</div>
                  <div className="tv-brand-divider"/>
                  <div className="tv-brand-actions">WATCH <b>·</b> CREATE <b>·</b> SHARE</div>
                </div>
                <div className="tv-screen-status"><i/> GLOBAL SIGNAL <span>4K UHD</span></div>
              </div>
              <div className="tv-speaker tv-speaker-right"><span/><span/><span/><span/><span/><i/></div>
            </div>
            <div className="frame-bottom"><span>01 — DISCOVER THE WORLD</span><span>WATCH ANYWHERE ↗</span></div>
          </div>
          <div className="float-card float-quality"><span>✦</span><div><strong>Global search</strong><small>MULTI-PLATFORM</small></div></div>
          <div className="float-card float-ai"><span>文</span><div><strong>Language discovery</strong><small>EXPLORE THE WORLD</small></div></div>
        </div>
        <div className="hero-bottom"><span>WATCH · DISCOVER · CONNECT</span><span>SCROLL TO EXPLORE ↓</span><span>EST. 2026</span></div>
      </section>

      <section className="quick-search" aria-label="Quick video search">
        <div className="quick-search-inner">
          <div className="quick-search-label">WHAT DO YOU WANT TO WATCH?</div>
          <div className="search-box quick-search-box">
            <span>⌕</span>
            <input
              aria-label="Search videos"
              value={query}
              onChange={e => {
                setQuery(e.target.value);
                setShowSearchSuggestions(true);
              }}
              onFocus={() => setShowSearchSuggestions(true)}
              onKeyDown={e => {
                if (e.key === "Enter") submitSearch();
                if (e.key === "Escape") setShowSearchSuggestions(false);
              }}
              placeholder="Search Hollywood movies, Indian songs, gaming and more..."
            />
            {query && (
              <button aria-label="Clear search" onClick={() => {
                setQuery("");
                setShowSearchSuggestions(true);
              }}>✕</button>
            )}
            <button
              type="button"
              className="quick-search-submit"
              onClick={() => submitSearch()}
            >Search ↗</button>
            <SearchSuggestions
              visible={showSearchSuggestions}
              query={query}
              suggestions={visibleSuggestions}
              onChoose={chooseSearchSuggestion}
            />
          </div>
          <div className="quick-search-hint">
            Search videos across YouTube, Vimeo and Dailymotion
          </div>
        </div>
      </section>


      <section className="home-featured-player-section" aria-label="Featured Viewers Tube video player">
  <div className="home-inline-player-heading">
    <span className="home-featured-player-eyebrow">VIEWERS TUBE PLAYER</span>
    <h2>Watch videos <span>right here.</span></h2>
    <p>Play selected videos directly in the central homepage player.</p>
  </div>
  <div className="home-inline-player-frame">
    {selectedExternalVideo ? (
      providerEmbedUrl(selectedExternalVideo) ? (
        <iframe
          key={`${selectedExternalVideo.provider}-${selectedExternalVideo.id}`}
          src={providerEmbedUrl(selectedExternalVideo) ?? undefined}
          title={`${selectedExternalVideo.title} — ${selectedExternalVideo.provider}`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          style={{ display: "block", width: "100%", aspectRatio: "16 / 9", border: 0, background: "#000" }}
        />
      ) : (
        <div className="home-inline-player-empty">
          {selectedExternalVideo.provider.toLowerCase() === "dailymotion" ? (
            <>
              <strong>Dailymotion playback opens on Dailymotion.</strong>
              <p>This video is available externally because embedded playback is not configured for this account.</p>
              <a
                href={`https://www.dailymotion.com/video/${encodeURIComponent(selectedExternalVideo.id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="join-button"
              >
                Watch on Dailymotion ↗
              </a>
            </>
          ) : (
            "This video provider cannot be embedded in the homepage player."
          )}
        </div>
      )
    ) : selectedNativeVideo ? (
      <NativeVideoPlayer videoId={selectedNativeVideo.id} />
    ) : (
      <div className="home-inline-player-empty">
        {nativeLoading ? "Loading Viewers Tube videos..." : nativeError ? (
          <>{nativeError} <button type="button" onClick={() => setNativeRetry(value => value + 1)}>Retry</button></>
        ) : "No public Viewers Tube videos are available yet."}
      </div>
    )}
  </div>
  {selectedExternalVideo && (
    <div className="home-inline-player-caption" style={{ marginTop: 12 }}>
      <strong>{selectedExternalVideo.title}</strong>
      <span>{selectedExternalVideo.creator} · {selectedExternalVideo.provider}</span>
    </div>
  )}
  {!selectedExternalVideo && selectedNativeVideo && (
    <details className="home-inline-player-details" open>
      <summary className="home-inline-player-details-toggle">
        <span>Video details &amp; controls</span>
      </summary>
      <div className="home-inline-player-details-content">
        <div className="home-inline-player-caption">
          <strong>{selectedNativeVideo.title}</strong>
          <span>{selectedNativeVideo.creator} · Selected Viewers Tube video</span>
        </div>
        <WatchPageActions
          key={`watch-actions-${selectedNativeVideo.id}`}
          title={selectedNativeVideo.title}
          videoId={selectedNativeVideo.id}
          shareUrl={`/watch?provider=viewers_tube&id=${encodeURIComponent(selectedNativeVideo.id)}`}
        />
        <WatchInteractions
          key={`watch-interactions-${selectedNativeVideo.id}`}
          videoId={selectedNativeVideo.id}
          title={selectedNativeVideo.title}
          creator={selectedNativeVideo.creator}
          description={selectedNativeVideo.description}
          commentsEnabled={selectedNativeVideo.commentsEnabled}
        />
      </div>
      <style jsx>{`
        .home-inline-player-details {
          margin-top: 12px;
          min-width: 0;
          border: 1px solid rgba(160, 175, 195, .28);
          border-radius: 14px;
          background: rgba(255, 255, 255, .035);
          overflow: hidden;
        }
        .home-inline-player-details-toggle {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 13px 16px;
          cursor: pointer;
          list-style: none;
          font-weight: 700;
          font-size: 14px;
          color: inherit;
          user-select: none;
        }
        .home-inline-player-details-toggle::-webkit-details-marker {
          display: none;
        }
        .home-inline-player-details-toggle::after {
          content: "+ Expand";
          flex: 0 0 auto;
          padding: 5px 11px;
          border: 1px solid rgba(160, 175, 195, .35);
          border-radius: 999px;
          font-size: 12px;
          font-weight: 600;
        }
        .home-inline-player-details[open] > .home-inline-player-details-toggle::after {
          content: "− Minimize";
        }
        .home-inline-player-details-toggle:hover {
          background: rgba(255, 255, 255, .055);
        }
        .home-inline-player-details-content {
          padding: 0 14px 12px;
          min-width: 0;
        }
        @media (max-width: 560px) {
          .home-inline-player-details-toggle {
            padding: 11px 12px;
            font-size: 13px;
          }
          .home-inline-player-details-content {
            padding: 0 9px 10px;
          }
        }
      `}</style>
    </details>
  )}
</section>

<NativeVideoCarousel
  videos={nativeVideos}
  loading={nativeLoading}
  activeVideoId={selectedNativeVideo?.id ?? ""}
  onSelect={video => { setSelectedExternalVideo(null); setSelectedNativeVideoId(video.id); }}
/>

      <PublicPodcastsSection />

      <section className="content-section" id="trending">
        <div className="section-heading"><div><div className="eyebrow">YOUR WORLD OF VIDEO</div><h2>Discover <span>something new.</span></h2></div><span className="result-count">{!searchEnabled ? "Ready to explore" : loading ? "Searching..." : `${videos.length} videos`}</span></div>

        <div className="search-panel">
          <div className="search-box main-search-box">
            <span>⌕</span>
            <input
              value={query}
              onChange={e => {
                setQuery(e.target.value);
                setShowSearchSuggestions(true);
              }}
              onFocus={() => setShowSearchSuggestions(true)}
              onKeyDown={e => {
                if (e.key === "Enter") submitSearch();
                if (e.key === "Escape") setShowSearchSuggestions(false);
              }}
              aria-label="Search videos, creators and topics" placeholder="Search YouTube, Vimeo and Dailymotion videos, creators, topics..."
            />
            {query && <button onClick={() => setQuery("")}>✕</button>}
            <SearchSuggestions
              visible={showSearchSuggestions}
              query={query}
              suggestions={visibleSuggestions}
              onChoose={chooseSearchSuggestion}
            />
          </div>
          <div className="filter-row">
            <label>PLATFORM<select value={provider} onChange={e=>setProvider(e.target.value)}>{providers.map(x=><option key={x}>{x}</option>)}</select></label>
            <label>COUNTRY<select value={country} onChange={e=>setCountry(e.target.value)}>{countries.map(x=><option key={x}>{x}</option>)}</select></label>
            <label>LANGUAGE<select value={language} onChange={e=>setLanguage(e.target.value)}>{languages.map(x=><option key={x}>{x}</option>)}</select></label>
            <button className={translated?"translate active-translate":"translate"} onClick={()=>setTranslated(!translated)}>文 {translated?"Auto translation ON":"Auto translate"}</button>
          </div>
          <div className="translation-note">{translated ? `Translating titles into ${language === "All languages" ? "English" : language}.` : "Live search powered by YouTube, Vimeo and Dailymotion. Results appear in their original language."}</div>
        </div>

        <div className="category-directory" aria-label="Video categories">
          {categoryDirectory.map(group => {
            const categoryIcon = ({
              "Music": "♫",
              "Movies": "▣",
              "For you": "✦",
              "Technology": "⌘",
              "Gaming": "🎮",
              "Education": "🎓",
              "Islamic": "☪",
              "News": "▤",
              "Kids & Children": "🧸",
              "Documentary": "🎬",
              "Travel": "✈",
              "Road Maps & Navigation": "🧭",
              "Health & Wellness": "♡",
              "Creativity": "✎",
              "Sex Education": "📘"
            } as Record<string, string>)[group.name] || "✦";

            const active = category === group.name ||
              group.subcategories.some(item => item === category);
            const expanded = expandedCategory === group.name;

            return (
              <div className="category-group" key={group.name}>
                <button
                  type="button"
                  className={`category category-parent${active ? " selected" : ""}`}
                  aria-expanded={group.subcategories.length ? expanded : undefined}
                  onClick={() => {
                    // Every parent category must update the actual search category.
                    // This refreshes YouTube, Vimeo and Dailymotion together.
                    selectCategory(group.name);

                    if (group.name === "For you" || !group.subcategories.length) {
                      setExpandedCategory("");
                      return;
                    }

                    setExpandedCategory(current =>
                      current === group.name ? "" : group.name
                    );
                  }}
                >
                  <span className="category-icon" aria-hidden="true">
                    {categoryIcon}
                  </span>
                  <span className="category-label">{group.name}</span>
                  {group.subcategories.length > 0 && (
                    <span className="category-chevron">
                      {expanded ? "−" : "+"}
                    </span>
                  )}
                </button>

                {expanded && group.subcategories.length > 0 && (
                  <div className="category-subcategories">
                    {group.subcategories.map(item => (
                      <button
                        type="button"
                        key={item}
                        className={`category category-child${category === item ? " selected" : ""}`}
                        onClick={() => selectCategory(item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            className="category category-parent adult-category"
            onClick={() => setAdultGateOpen(true)}
          >
            <span className="category-icon" aria-hidden="true">🔞</span>
            <span className="category-label">18+ Adult</span>
            <span className="adult-external-mark">↗</span>
          </button>
        </div>

        {adultGateOpen && (
          <div role="dialog" aria-modal="true" aria-labelledby="adult-title" style={{position:"fixed",inset:0,zIndex:1000,background:"rgba(5,5,15,.94)",display:"flex",alignItems:"center",justifyContent:"center",padding:24}}>
            <div style={{width:"100%",maxWidth:440,background:"#171426",border:"1px solid #59436e",borderRadius:18,padding:28,textAlign:"center",color:"#fff"}}>
              <div style={{fontSize:38,marginBottom:12}}>🔞</div>
              <h2 id="adult-title" style={{fontSize:24,marginBottom:12}}>18+ Adult Content</h2>
              <p style={{color:"#c4bfd0",lineHeight:1.6,marginBottom:22}}>This link leads to an external adult website. You must be at least 18 years old, or the age of majority in your location, whichever is higher. Adult content will open on TXXX.porn, not inside Viewers Tube.</p>
              <a href="https://www.txxx.porn/" target="_blank" rel="noopener noreferrer" className="join-button" onClick={()=>setAdultGateOpen(false)} style={{display:"inline-block",marginBottom:14}}>I confirm I&apos;m 18+ · Continue ↗</a>
              <div><button className="category" onClick={()=>setAdultGateOpen(false)}>Cancel · Go back</button></div>
              <small style={{display:"block",color:"#9992aa",marginTop:18}}>External link only. TXXX search integration is not connected.</small>
            </div>
          </div>
        )}

        {!searchEnabled && !loading && (
          <div className="empty-state">
            <strong>Ready to discover videos</strong>
            <p>Enter a search above or choose a category to find videos across your selected platforms.</p>
          </div>
        )}
        {error && <div className="empty-state"><strong>Search notice</strong><p>{error}</p></div>}
        {loading && <div className="empty-state"><strong>Finding videos...</strong><p>Searching YouTube for your selection.</p></div>}

        {!loading && !error && videos.length > 0 && (
          <div className="provider-carousel-list">
            {(["YouTube", "Vimeo", "Dailymotion"] as const).map(platform => {
              const platformVideos = videos
                .filter(video => video.provider === platform)
                .slice(0, 12);

              if (!platformVideos.length) return null;

              const platformKey = platform.toLowerCase();
              const logo = platform === "YouTube"
                ? "https://cdn.simpleicons.org/youtube/FF0033"
                : platform === "Vimeo"
                  ? "https://cdn.simpleicons.org/vimeo/1AB7EA"
                  : "https://cdn.simpleicons.org/dailymotion/FFFFFF";

              return (
                <section
                  className={`provider-carousel-section provider-carousel-${platformKey}`}
                  key={platform}
                >
                  <div className="provider-carousel-heading">
                    <div className="provider-carousel-brand">
                      <Image
                        src={logo}
                        alt={`${platform} logo`}
                        width={32}
                        height={32}
                        unoptimized
                      />
                      <div>
                        <h3>{platform}</h3>
                        <p>Discover videos on {platform}</p>
                      </div>
                    </div>

                    <div className="provider-carousel-controls">
                      <span>{platformVideos.length} / 12 videos</span>
                      <button
                        type="button"
                        aria-label={`Scroll ${platform} videos left`}
                        onClick={() =>
                          document.getElementById(`provider-carousel-${platformKey}`)
                            ?.scrollBy({ left: -600, behavior: "smooth" })
                        }
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        aria-label={`Scroll ${platform} videos right`}
                        onClick={() =>
                          document.getElementById(`provider-carousel-${platformKey}`)
                            ?.scrollBy({ left: 600, behavior: "smooth" })
                        }
                      >
                        ›
                      </button>
                    </div>
                  </div>

                  <div
                    className="provider-carousel-track"
                    id={`provider-carousel-${platformKey}`}
                    aria-label={`${platform} video carousel`}
                  >
                    {platformVideos.map((v, i) => (
                      <article
                        className="video-card provider-carousel-card"
                        key={`${v.provider}-${v.id}`}
                      >
                        <a
                          href={watchHref(v)}
                          onClick={event => {
                            event.preventDefault();
                            selectExternalVideo({
                              id: v.id,
                              title: v.title,
                              creator: v.creator,
                              provider: v.provider
                            });
                          }}
                          className={`video-art art-${["one","two","three","four","five","six","seven","eight"][i % 8]}`}
                          style={{display:"block",position:"relative"}}
                        >
                          {v.thumbnail && (
                            <Image
                              src={v.thumbnail}
                              alt={v.title}
                              fill
                              sizes="(max-width: 650px) 75vw, 300px"
                              unoptimized
                              style={{objectFit:"cover"}}
                            />
                          )}
                          <span
                            className={`video-tag provider-tag provider-${platformKey}`}
                            style={{zIndex:1}}
                          >
                            {platform}
                          </span>
                          <span className="art-number" style={{zIndex:1}}>
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="art-play" style={{zIndex:1}}>▶</span>
                        </a>

                        <div className="video-info">
                          <div className="creator-avatar">
                            {v.creator.charAt(0)}
                          </div>
                          <div className="video-text">
                            <h3>
                              <a
                                href={watchHref(v)}
                                onClick={event => {
                                  event.preventDefault();
                                  selectExternalVideo({
                                    id: v.id,
                                    title: v.title,
                                    creator: v.creator,
                                    provider: v.provider
                                  });
                                }}
                              >
                                {translated ? translatedTitles[v.id] || v.title : v.title}
                              </a>
                            </h3>

                            <details className="video-card-expand">
                              <summary>
                                <span className="expand-more">More details</span>
                                <span className="expand-less">Less details</span>
                              </summary>
                              <p className="video-card-full-title">
                                {translated ? translatedTitles[v.id] || v.title : v.title}
                              </p>
                            </details>

                            <p>{v.creator}</p>
                            <small>
                              {v.published
                                ? new Date(v.published).toLocaleDateString()
                                : "Video"}
                              {" · "}
                              <a
                                href={v.url}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Original ↗
                              </a>
                            </small>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {searchEnabled && !loading && !error && videos.length === 0 && (
          <div className="empty-state">
            <strong>
              {category === "Bollywood Movies Full" || category === "Hollywood Movies Full"
                ? "No approved official movies found"
                : "No videos found"}
            </strong>
            <p>
              {category === "Bollywood Movies Full" || category === "Hollywood Movies Full"
                ? "Only videos from verified official studio or distributor sources are shown in this category. Try again later or adjust your search."
                : "Try another search or change your filters."}
            </p>
            <button
              className="join-button"
              onClick={() => {
                setQuery("");
                setSubmittedQuery("");
                setProvider("All platforms");
                setCountry("Worldwide");
                setLanguage("All languages");
                setSearchEnabled(true);
                setSearchVersion(current => current + 1);
              }}
            >
              Clear filters ↗
            </button>
          </div>
        )}


      </section>

      <section className="content-section" id="my-channel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">FROM THE FOUNDER</div>
            <h2>Adnan Sajjad — <span>My Channel.</span></h2>
          </div>
          {myChannel && <a className="text-link" href="https://www.youtube.com/@adnansajjad786/videos" target="_blank" rel="noopener noreferrer">View all videos ↗</a>}
        </div>

        {myChannel && (
          <div style={{display:"flex",alignItems:"center",gap:14,margin:"24px 0 28px"}}>
            {myChannel.thumbnail && <Image src={myChannel.thumbnail} alt={myChannel.title} width={54} height={54} unoptimized style={{width:54,height:54,borderRadius:"50%",objectFit:"cover"}} />}
            <div>
              <strong style={{fontSize:15}}>{myChannel.title}</strong>
              <p style={{fontSize:11,color:"#9998ab",margin:"5px 0 0"}}>Official YouTube channel · Latest uploads</p>
            </div>
          </div>
        )}

        {myChannelLoading && <div className="empty-state"><strong>Loading your channel...</strong><p>Fetching your latest YouTube videos.</p></div>}
        {myChannelError && <div className="empty-state"><strong>Channel notice</strong><p>{myChannelError}</p><button type="button" onClick={() => setMyChannelRetry(value => value + 1)}>Retry</button></div>}

        {!myChannelLoading && !myChannelError && myVideos.length > 0 && (
          <div className="video-grid">
            {myVideos.map((v,i)=><article className="video-card" key={v.id}>
              <a href={watchHref(v)} onClick={event => { event.preventDefault(); selectExternalVideo({ id: v.id, title: v.title, creator: v.creator, provider: v.provider }); }} className={`video-art art-${["one","two","three","four","five","six","seven","eight"][i%8]}`} style={{display:"block",position:"relative"}}>
                {v.thumbnail && <Image src={v.thumbnail} alt={v.title} fill sizes="(max-width: 650px) 100vw, 25vw" unoptimized style={{objectFit:"cover"}} />}
                <span className="video-tag" style={{zIndex:1}}>YouTube</span>
                <span className="art-number" style={{zIndex:1}}>{String(i+1).padStart(2,"0")}</span>
                <span className="art-play" style={{zIndex:1}}>▶</span>
              </a>
              <div className="video-info">
                <div className="creator-avatar">A</div>
                <div className="video-text">
                  <h3><a href={watchHref(v)} onClick={event => { event.preventDefault(); selectExternalVideo({ id: v.id, title: v.title, creator: v.creator, provider: v.provider }); }}>{v.title}</a></h3>
                  <p>{v.creator}</p>
                  <small>{v.published ? new Date(v.published).toLocaleDateString() : "YouTube video"} · <a href={v.url} target="_blank" rel="noopener noreferrer">Original ↗</a></small>
                </div>
              </div>
            </article>)}
          </div>
        )}

        {!myChannelLoading && !myChannelError && myVideos.length === 0 && <div className="empty-state"><strong>No public videos found</strong><p>Your channel is connected, but no public uploads were returned.</p></div>}
      </section>


      <section className="content-section" id="terabox-library">
        <div className="section-heading">
          <div>
            <div className="eyebrow">TERABOX COLLECTION</div>
            <h2>More to watch. <span>More to discover.</span></h2>
          </div>
          <span className="result-count">TERABOX</span>
        </div>

        <article className="video-card" style={{maxWidth:520,marginTop:24}}>
          <a
            href="https://1024terabox.com/s/18PLgFoa6h9Mk-uEniDuFHA"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open the Viewers Tube TeraBox collection"
            style={{
              display:"flex",
              minHeight:190,
              alignItems:"center",
              justifyContent:"center",
              flexDirection:"column",
              gap:12,
              background:"linear-gradient(135deg,#172554,#312e81,#581c87)",
              color:"#fff",
              textDecoration:"none",
              borderRadius:14
            }}
          >
            <span style={{fontSize:42,fontWeight:800,letterSpacing:2}}>TB</span>
            <strong style={{fontSize:17}}>VIEWERS TUBE COLLECTION</strong>
            <span style={{fontSize:12,opacity:.85}}>TeraBox shared folder</span>
          </a>
          <div className="video-info">
            <div className="creator-avatar">T</div>
            <div className="video-text">
              <h3>My TeraBox collection</h3>
              <p>Shared videos and files hosted on TeraBox</p>
              <small>
                <a
                  href="https://1024terabox.com/s/18PLgFoa6h9Mk-uEniDuFHA"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open collection on TeraBox ↗
                </a>
              </small>
            </div>
          </div>
        </article>
      </section>

      <section className="official-profiles" id="official-profiles">
        <div className="profiles-heading">
          <div className="eyebrow">THE PERSON BEHIND VIEWERS TUBE</div>
          <h2>Adnan Sajjad — <span>Official Profiles &amp; Connect.</span></h2>
          <p>Explore my professional profiles, websites, social channels and contact options in one place.</p>
        </div>

        <div className="profile-feature profile-feature-orbit">
        <div className="profile-orbit-stage">
          <div className="orbit-ring orbit-ring-one">
            <a className="orbit-icon" href="https://www.linkedin.com/in/adnan-sajjad-b48567262/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn"><Image src="https://cdn.simpleicons.org/linkedin/0A66C2" alt="LinkedIn" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://github.com/AdnanSajjad786" target="_blank" rel="noopener noreferrer" aria-label="GitHub"><Image src="https://cdn.simpleicons.org/github/FFFFFF" alt="GitHub" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://www.facebook.com/profile.php?id=61580769429465" target="_blank" rel="noopener noreferrer" aria-label="Facebook"><Image src="https://cdn.simpleicons.org/facebook/0866FF" alt="Facebook" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://www.instagram.com/adnansajjad786" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><Image src="https://cdn.simpleicons.org/instagram/E4405F" alt="Instagram" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://www.youtube.com/@adnansajjad786" target="_blank" rel="noopener noreferrer" aria-label="YouTube"><Image src="https://cdn.simpleicons.org/youtube/FF0033" alt="YouTube" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://www.tiktok.com/@adnan.sajjad.addy" target="_blank" rel="noopener noreferrer" aria-label="TikTok"><Image src="https://cdn.simpleicons.org/tiktok/FFFFFF" alt="TikTok" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://x.com/AdnanSajjadnew" target="_blank" rel="noopener noreferrer" aria-label="X"><Image src="https://cdn.simpleicons.org/x/FFFFFF" alt="X" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://www.pinterest.com/adnansajjadnew786" target="_blank" rel="noopener noreferrer" aria-label="Pinterest"><Image src="https://cdn.simpleicons.org/pinterest/E60023" alt="Pinterest" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://www.snapchat.com/add/adnansajjadkhi" target="_blank" rel="noopener noreferrer" aria-label="Snapchat"><Image src="https://cdn.simpleicons.org/snapchat/FFFC00" alt="Snapchat" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://www.twitch.tv/adnansajjad" target="_blank" rel="noopener noreferrer" aria-label="Twitch"><Image src="https://cdn.simpleicons.org/twitch/9146FF" alt="Twitch" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://www.dailymotion.com/user/adnansajjad786" target="_blank" rel="noopener noreferrer" aria-label="Dailymotion"><Image src="https://cdn.simpleicons.org/dailymotion/FFFFFF" alt="Dailymotion" width={25} height={25} unoptimized /></a>
            <a className="orbit-icon" href="https://www.threads.com/@adnansajjad786" target="_blank" rel="noopener noreferrer" aria-label="Threads"><Image src="https://cdn.simpleicons.org/threads/FFFFFF" alt="Threads" width={25} height={25} unoptimized /></a>
          </div>
          <div className="profile-center-photo">
            <Image src="/images/adnan-sajjad.png" alt="Adnan Sajjad" width={190} height={190} priority style={{width:"100%",height:"100%",objectFit:"cover",objectPosition:"center 25%",borderRadius:"50%"}} />
          </div>
          <div className="orbit-center-label">ADNAN<br/>SAJJAD</div>
        </div>
        <div className="profile-intro profile-intro-centered">
          <div className="eyebrow">FOUNDER &amp; CREATOR</div>
          <h3>Adnan Sajjad</h3>
          <p>Creator of Viewers Tube. Connect with me through my official professional, creative and social platforms.</p>
          <div className="snap-details">
            <span>Snapchat username</span><strong>adnansajjadkhi</strong>
            <span>Snapchat Business ID</span><strong>68f75f72-5b84-44b0-9981-b5c8ee75d278</strong>
          </div>
        </div>
      </div>

      <div className="profile-groups">
          {profileGroups.map((group, index) => (
            <div className="profile-group" key={group.title}>
              <div className="profile-group-heading">
                <span className="profile-group-number">{String(index + 1).padStart(2, "0")}</span>
                <div><h3>{group.title}</h3><p>{group.subtitle}</p></div>
                <span className="profile-count">{group.links.length} LINKS</span>
              </div>
              <div className="profile-link-grid">
                {group.links.map(([label, url]) => (
                  <a className="profile-link" href={url} key={label}
                    target={url.startsWith("mailto:") ? undefined : "_blank"}
                    rel={url.startsWith("mailto:") ? undefined : "noopener noreferrer"}>
                    <span className="profile-link-icon">↗</span>
                    <span>{label}</span>
                    <span className="profile-link-arrow">↗</span>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="profile-disclaimer">External websites open in a new tab. Some private-network links may only work when connected to the relevant network.</p>
      </section>

      <section className="creator-banner" id="creators"><div><div className="eyebrow">YOUR STORY DESERVES A STAGE</div><h2>Create without<br/><span>limits.</span></h2><p>Build your channel, share your work and grow a community around what you love.</p><a className="join-button large" href={creatorAction.href} aria-label={creatorAction.label}>{creatorAction.label}</a></div><div className="creator-side"><div className="creator-stat"><strong>01</strong><span>Your channel.<br/>Your identity.</span></div><div className="creator-stat"><strong>02</strong><span>Your audience.<br/>Your community.</span></div><div className="creator-stat"><strong>03</strong><span>Your creativity.<br/>Your future.</span></div></div></section>

      <PublicPostsSection />

      <footer className="footer"><a className="brand" href="#"><span className="brand-symbol">V</span><span>VIEWERS<span className="brand-accent">TUBE</span><small>WATCH · CREATE · SHARE</small></span></a><div className="footer-credit">Created & founded by <strong>Adnan Sajjad</strong><br/><span>© 2026 Viewers Tube. All rights reserved.</span></div><div className="footer-links"><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/contact">Contact</a><a href="/creator-guidelines">Creator Guidelines</a></div></footer>
    </main>
  );
}
