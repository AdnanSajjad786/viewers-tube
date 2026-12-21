"use client";

import { useState } from "react";
import Link from "next/link";
import InternalCategoryExplorer from "@/app/components/internal-category-explorer";
import { categoryDirectory } from "@/lib/external-video-categories";

type ExternalVideo = {
  id: string;
  title: string;
  creator: string;
  provider: string;
  thumbnail?: string;
  url?: string;
};

type LibraryVideo = {
  id: string;
  title: string;
  creator: string;
  thumbnail?: string | null;
  category?: string | null;
  isShort?: boolean;
  ownerType?: string;
};

const providers = ["All platforms", "YouTube", "Vimeo", "Dailymotion"];
const countries = ["Worldwide", "USA", "UK", "France", "Japan", "Korea"];
const languages = ["All languages", "English", "French", "Arabic"];

const field: React.CSSProperties = {
  width: "100%", minWidth: 0, padding: "11px 12px",
  color: "#f5f7fb", background: "#080f1b",
  border: "1px solid #394860", borderRadius: 9,
};

export default function WatchDiscoveryPanel() {
  const [internalQuery, setInternalQuery] = useState("");
  const [internalItems, setInternalItems] = useState<LibraryVideo[]>([]);
  const [internalLoading, setInternalLoading] = useState(false);
  const [internalError, setInternalError] = useState("");

  const [externalQuery, setExternalQuery] = useState("");
  const [externalItems, setExternalItems] = useState<ExternalVideo[]>([]);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState("");
  const [provider, setProvider] = useState("All platforms");
  const [country, setCountry] = useState("Worldwide");
  const [language, setLanguage] = useState("All languages");
  const [category, setCategory] = useState("");
  const [expandedCategory, setExpandedCategory] = useState("");
  const [adultGateOpen, setAdultGateOpen] = useState(false);

  async function searchInternal(event: React.FormEvent) {
    event.preventDefault();
    setInternalLoading(true);
    setInternalError("");
    try {
      const params = new URLSearchParams({
        q: internalQuery.trim(), page: "1", limit: "24",
      });
      const response = await fetch(`/api/videos/library?${params}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.items)) {
        throw new Error(data.error || "Could not search the Viewers Tube Library.");
      }
      setInternalItems(data.items);
    } catch (error) {
      setInternalItems([]);
      setInternalError(error instanceof Error ? error.message : "Internal search failed.");
    } finally {
      setInternalLoading(false);
    }
  }

  async function searchExternal(nextCategory = category) {
    setExternalLoading(true);
    setExternalError("");
    try {
      const params = new URLSearchParams({
        q: externalQuery.trim(),
        category: nextCategory === "For you" ? "" : nextCategory,
        country: country === "Worldwide" ? "" : country,
        language: language === "All languages" ? "" : language,
        provider,
      });
      const response = await fetch(`/api/search?${params}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "External search failed.");
      setExternalItems(Array.isArray(data.items) ? data.items : []);
    } catch (error) {
      setExternalItems([]);
      setExternalError(error instanceof Error ? error.message : "External search failed.");
    } finally {
      setExternalLoading(false);
    }
  }

  function chooseCategory(name: string) {
    setCategory(name);
    void searchExternal(name);
  }

  return (
    <section aria-label="Watch page video discovery" style={{
      margin: "24px 0 30px", padding: 20, borderRadius: 16,
      background: "#0c1422", border: "1px solid #29364b",
    }}>
      <div style={{ color: "#70e5ed", fontSize: 11, fontWeight: 800, letterSpacing: 2 }}>
        FIND YOUR NEXT VIDEO
      </div>
      <h2 style={{ margin: "7px 0 18px", fontSize: "clamp(22px,3vw,30px)" }}>
        Search &amp; discover
      </h2>

      <section aria-label="Internal Viewers Tube search">
        <h3 style={{ margin: "0 0 9px" }}>Viewers Tube Library</h3>
        <form onSubmit={searchInternal} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input value={internalQuery} onChange={e => setInternalQuery(e.target.value)}
            placeholder="Search uploaded videos and Shorts..."
            aria-label="Search Viewers Tube Library" style={{ ...field, flex: "1 1 240px" }} />
          <button type="submit" disabled={internalLoading}
            style={{ padding: "10px 18px", border: 0, borderRadius: 9,
              background: "#70e5ed", color: "#07111a", fontWeight: 800, cursor: "pointer" }}>
            {internalLoading ? "Searching…" : "Search Library"}
          </button>
        </form>
        {internalError && <p role="alert" style={{ color: "#ffb5b5" }}>{internalError}</p>}
        {internalItems.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10, marginTop: 12 }}>
            {internalItems.map(item => (
              <Link key={item.id} href={`/watch?provider=viewers_tube&id=${encodeURIComponent(item.id)}`}
                style={{ color: "#f5f7fb", textDecoration: "none", padding: 11,
                  borderRadius: 10, background: "#111d30", border: "1px solid #34445d" }}>
                {item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy"
                  style={{ width: "100%", aspectRatio: "16/9", objectFit: "cover", borderRadius: 7 }} />}
                <strong style={{ display: "block", marginTop: 7 }}>{item.title}</strong>
                <small style={{ color: "#aab2c5" }}>{item.creator} · {item.category || "Uncategorized"}</small>
              </Link>
            ))}
          </div>
        )}
        <p style={{ color: "#aab2c5", fontSize: 12, margin: "8px 0 0" }}>
          Searches Viewers Tube uploads only. External platforms are searched separately below.
        </p>
      </section>

      <div style={{ height: 1, background: "#29364b", margin: "22px 0" }} />

      <section aria-label="External video discovery">
        <h3 style={{ margin: "0 0 9px" }}>External Video Discovery</h3>
        <form onSubmit={e => { e.preventDefault(); void searchExternal(); }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input value={externalQuery} onChange={e => setExternalQuery(e.target.value)}
            placeholder="Search YouTube, Vimeo and Dailymotion..."
            aria-label="Search external video platforms" style={{ ...field, flex: "1 1 240px" }} />
          <button type="submit" disabled={externalLoading}
            style={{ padding: "10px 18px", border: 0, borderRadius: 9,
              background: "#70e5ed", color: "#07111a", fontWeight: 800, cursor: "pointer" }}>
            {externalLoading ? "Searching…" : "Search External"}
          </button>
        </form>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 8, marginTop: 10 }}>
          <label style={{ color: "#aab2c5", fontSize: 12 }}>PLATFORM
            <select value={provider} onChange={e => setProvider(e.target.value)} style={field}>
              {providers.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label style={{ color: "#aab2c5", fontSize: 12 }}>COUNTRY
            <select value={country} onChange={e => setCountry(e.target.value)} style={field}>
              {countries.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label style={{ color: "#aab2c5", fontSize: 12 }}>LANGUAGE
            <select value={language} onChange={e => setLanguage(e.target.value)} style={field}>
              {languages.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(125px,1fr))", gap: 7, marginTop: 14 }}>
          {categoryDirectory.map(group => (
            <div key={group.name}>
              <button type="button" onClick={() => {
                setExpandedCategory(current => current === group.name ? "" : group.name);
                chooseCategory(group.name);
              }} aria-expanded={expandedCategory === group.name}
                style={{ ...field, cursor: "pointer", fontWeight: 700,
                  borderColor: category === group.name ? "#70e5ed" : "#394860" }}>
                {group.name} {group.subcategories.length ? (expandedCategory === group.name ? "−" : "+") : ""}
              </button>
              {expandedCategory === group.name && group.subcategories.length > 0 && (
                <div style={{ display: "grid", gap: 5, marginTop: 5 }}>
                  {group.subcategories.map(sub => (
                    <button key={sub} type="button" onClick={() => chooseCategory(sub)}
                      style={{ ...field, cursor: "pointer", textAlign: "left", fontSize: 12,
                        borderColor: category === sub ? "#70e5ed" : "#394860" }}>
                      {sub}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <button type="button" onClick={() => setAdultGateOpen(true)}
            style={{ ...field, cursor: "pointer", fontWeight: 700 }}>🔞 18+ Adult</button>
        </div>

        {adultGateOpen && (
          <div role="dialog" aria-modal="true" aria-label="18 plus external content"
            style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(5,5,15,.94)",
              display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div style={{ maxWidth: 440, padding: 25, borderRadius: 16,
              background: "#171426", color: "#fff", textAlign: "center" }}>
              <h3>18+ Adult Content</h3>
              <p style={{ color: "#c4bfd0", lineHeight: 1.6 }}>
                This opens an external website. You must meet the age of majority applicable in your location.
              </p>
              <a href="https://www.txxx.porn/" target="_blank" rel="noopener noreferrer"
                onClick={() => setAdultGateOpen(false)} style={{ color: "#70e5ed" }}>
                I confirm I am 18+ · Continue
              </a>
              <p><button type="button" onClick={() => setAdultGateOpen(false)}>Cancel</button></p>
            </div>
          </div>
        )}

        {externalError && <p role="alert" style={{ color: "#ffb5b5" }}>{externalError}</p>}
        {externalLoading && <p style={{ color: "#aab2c5" }}>Searching external platforms…</p>}
        {!externalLoading && externalItems.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10, marginTop: 14 }}>
            {externalItems.map((item, index) => (
              <Link key={`${item.provider}-${item.id}-${index}`}
                href={`/watch?${new URLSearchParams({ provider: item.provider, id: item.id, title: item.title, creator: item.creator })}`}
                style={{ color: "#f5f7fb", textDecoration: "none", padding: 11,
                  borderRadius: 10, background: "#111d30", border: "1px solid #34445d" }}>
                {item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy"
                  style={{ width: "100%", aspectRatio: "16/9", objectFit: "cover", borderRadius: 7 }} />}
                <strong style={{ display: "block", marginTop: 7 }}>{item.title}</strong>
                <small style={{ color: "#aab2c5" }}>{item.creator} · {item.provider}</small>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div style={{ height: 1, background: "#29364b", margin: "22px 0" }} />
      <InternalCategoryExplorer />
    </section>
  );
}
