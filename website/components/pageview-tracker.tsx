"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { recordDailyVisitor } from "@/lib/daily-visitors.mjs";

type EntrySource =
  | "google"
  | "other-search"
  | "instagram"
  | "facebook" | "tiktok" | "whatsapp" | "marketing"
  | "instagram-link" | "pinterest-link" | "facebook-link" | "tiktok-link" | "whatsapp-link"
  | "other-social"
  | "pinterest"
  | `pinterest-p0${2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`
  | "direct-unknown"
  | "other-website";

const pageViewEndpoint = "/pageview.php";

function hostMatches(hostname: string, domain: string) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function classifyEntrySource(referrer: string): EntrySource | undefined {
  try {
    const hostname = referrer ? new URL(referrer).hostname.toLowerCase() : "";
    if (hostname === window.location.hostname.toLowerCase()
        || ["carmaja-perlen.de", "stripe.com", "klarna.com"].some((domain) => hostMatches(hostname, domain))) {
      return undefined;
    }
    // Nur feste Kategorien, auch wenn der Link weitere Parameter enthält.
    const separate = process.env.NEXT_PUBLIC_PIN_SOURCES_ENABLED === "true";
    const params = new URLSearchParams(window.location.search);
    const source = params.getAll("utm_source").length === 1 ? params.get("utm_source")?.toLowerCase() : undefined;
    if (source === "pinterest") {
      if (!separate) return "other-social";
      const code = params.get("utm_content")?.toLowerCase();
      if (params.get("utm_medium") === "organic_social"
          && params.get("utm_campaign") === "carmaja_weihnachten_2026"
          && code && /^p0[2-9]$/u.test(code)) {
        return ("pinterest-" + code) as EntrySource;
      }
      return "pinterest-link";
    }
    if (source === "instagram") return separate ? "instagram-link" : "instagram";
    if (source === "facebook" || source === "tiktok" || source === "whatsapp") {
      return separate ? `${source}-link` : "other-social";
    }
    if (separate && source === "carmaja" && params.getAll("utm_medium").length === 1
        && ["qr", "print", "email", "campaign"].includes(params.get("utm_medium")?.toLowerCase() ?? "")) {
      return "marketing";
    }
    if (source === "google" && params.get("utm_medium") === "organic") return "google";
    if (!hostname) return "direct-unknown";
    if (["pinterest.com", "pinterest.de", "pinterest.at", "pinterest.ch", "pinterest.co.uk", "pin.it"].some((domain) => hostMatches(hostname, domain))) {
      return separate ? "pinterest" : "other-social";
    }
    if (/(^|\.)google\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/u.test(hostname)) {
      return "google";
    }
    if (["bing.com", "duckduckgo.com", "ecosia.org", "search.yahoo.com", "startpage.com"].some((domain) => hostMatches(hostname, domain))) {
      return "other-search";
    }
    if (hostMatches(hostname, "instagram.com")) {
      return "instagram";
    }
    if (hostMatches(hostname, "facebook.com") || hostMatches(hostname, "fb.me")) return separate ? "facebook" : "other-social";
    if (hostMatches(hostname, "tiktok.com")) return separate ? "tiktok" : "other-social";
    if (hostMatches(hostname, "whatsapp.com") || hostMatches(hostname, "wa.me")) return separate ? "whatsapp" : "other-social";
    if (["x.com", "t.co", "linkedin.com"].some((domain) => hostMatches(hostname, domain))) {
      return "other-social";
    }

    return "other-website";
  } catch {
    return "direct-unknown";
  }
}

function sendPageView(path: string, source?: EntrySource) {
  const payload = new URLSearchParams({ path });

  if (source) {
    payload.set("source", source);
  }

  const body = new Blob([payload.toString()], {
    type: "application/x-www-form-urlencoded;charset=UTF-8",
  });

  if (navigator.sendBeacon?.(pageViewEndpoint, body)) {
    return;
  }

  void fetch(pageViewEndpoint, {
    method: "POST",
    body: payload,
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => undefined);
}

export function PageViewTracker() {
  const pathname = usePathname();
  const isInitialPage = useRef(true);
  const testRun = useRef(false);

  useEffect(() => {
    // Eigene Prüfläufe, Browserautomatisierung und ausdrücklich ausgewiesene Crawler auslassen.
    if (new URLSearchParams(window.location.search).get("statistik") === "test") testRun.current = true;
    if (!pathname || testRun.current || navigator.webdriver || /(?:Googlebot|bingbot|Pinterestbot|facebookexternalhit|GPTBot)\b/iu.test(navigator.userAgent)
        || /^\/(?:admin|artikelverwaltung|statistik|armbaender\/cp-2026-0022)(?:[-/]|$)/u.test(pathname)) {
      return;
    }

    const source = isInitialPage.current
      ? classifyEntrySource(document.referrer)
      : undefined;

    isInitialPage.current = false;
    sendPageView(pathname, source);
    // Separate, default-off preparation. Never reuse shop or authentication identifiers.
    const countVisitor = () => {
      if (process.env.NEXT_PUBLIC_DAILY_VISITORS_ENABLED !== "true") return;
      try {
        void recordDailyVisitor({
          enabled: true, cookie: () => document.cookie, setCookie: (value) => { document.cookie = value; },
          locks: navigator.locks, crypto: window.crypto, fetch: window.fetch.bind(window),
        }, pathname.endsWith("/") ? pathname : `${pathname}/`);
      } catch { /* Storage can be unavailable even before the collector is called. */ }
    };
    countVisitor();
    const onVisible = () => { if (document.visibilityState === "visible") countVisitor(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("carmaja:analytics-consent", countVisitor);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("carmaja:analytics-consent", countVisitor);
    };
  }, [pathname]);

  return null;
}
