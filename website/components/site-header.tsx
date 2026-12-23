"use client";

/* oxlint-disable nextjs/no-img-element -- Versioned static variants preserve the logo without a runtime optimizer. */
import brandImage from "@/content/brand-image-sources.json";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { siteContent } from "@/content/site-content";
import { ShopCartLink } from "@/components/shop-cart";

export function SiteHeader() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const [brandPrimary, brandSecondary] = siteContent.brandName.split("-");
  const brandRemainder = brandPrimary.slice(1);

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [isMenuOpen]);

  return (
    <header className="v2-header">
      <div className="content-shell v2-header-inner">
        <Link
          className="v2-brand"
          href="/"
          aria-label={`${siteContent.brandName} – Startseite`}
          onClick={() => setIsMenuOpen(false)}
        >
          <picture className="responsive-picture">
            <source type="image/webp" srcSet={brandImage.webpSrcSet} sizes="44px" />
            <img className="v2-brand-logo" src={brandImage.fallback}
              srcSet={brandImage.pngSrcSet} sizes="44px" alt=""
              width={128} height={128} loading="eager" decoding="async" />
          </picture>
          <span className="v2-brand-wordmark" aria-hidden="true">
            <span className="v2-brand-primary">{brandRemainder}</span>
            {brandSecondary ? (
              <span className="v2-brand-secondary">
                {brandSecondary.toUpperCase()}
              </span>
            ) : null}
          </span>
        </Link>

        <button
          className="v2-menu-toggle"
          type="button"
          aria-label={isMenuOpen ? "Menü schließen" : "Menü öffnen"}
          aria-expanded={isMenuOpen}
          aria-controls="site-navigation"
          onClick={() => setIsMenuOpen((isOpen) => !isOpen)}
          ref={menuButtonRef}
        >
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span aria-hidden="true" />
        </button>

        <nav
          className="v2-navigation-panel"
          id="site-navigation"
          aria-label="Hauptnavigation"
          data-open={isMenuOpen}
        >
          <ul className="v2-navigation">
            {siteContent.navigation.map((item) => {
              const isActive = item.href === "/armbaender/"
                ? pathname.startsWith("/armbaender/")
                : pathname === item.href;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    data-active={isActive}
                    onClick={() => setIsMenuOpen(false)}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li className="boho-size">
              <Link href="/armbandgroesse/" onClick={() => setIsMenuOpen(false)}
                aria-current={pathname === "/armbandgroesse/" ? "page" : undefined}>Größenhilfe</Link>
            </li>
          </ul>
        </nav>
        <div className="boho-bag"><ShopCartLink /></div>
      </div>
    </header>
  );
}
