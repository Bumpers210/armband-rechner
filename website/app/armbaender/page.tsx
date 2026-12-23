import type { Metadata } from "next";
import Link from "next/link";

import { ProductList } from "@/components/product-list";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { siteTarget } from "@/config/site-target";
import { braceletLabel } from "@/content/site-content";
import { braceletSetsAnchor, firstBraceletSet, visibleProducts } from "@/content/products";

export const metadata: Metadata = {
  title: `${braceletLabel} – Übersicht`,
  description: `${braceletLabel}. Vergleiche Farben, Materialien und Größen und finde dein Lieblingsarmband.`,
  alternates: {
    canonical: "/armbaender/",
  },
  robots: siteTarget.isTest
    ? {
        index: false,
        follow: false,
        noimageindex: true,
      }
    : undefined,
};

export default function ProductsPage() {
  return (
    <div className="v2-page">
      <SiteHeader />

      <main id="main-content" className="products-main">
        <section className="products-intro">
          <div className="content-shell products-intro-inner">
            <p className="v2-eyebrow">Lieblingsfarben</p>
            <h1>{braceletLabel}</h1>
            <p>
              Welche Farbe passt zu dir? Schau dir
              die Steine aus der Nähe an und vergleiche Material und Größe.{" "}
              <Link className="v2-text-link" href="/armbandgroesse/">
                So ermittelst du die passende Armbandgröße.
              </Link>
              {firstBraceletSet ? (
                <>
                  <br />
                  <a className="v2-text-link" href={`#${braceletSetsAnchor}`}>
                    Armband-Sets für Erwachsene und Kinder
                  </a>
                </>
              ) : null}
            </p>
          </div>
        </section>

        <section className="products-list-section" aria-label="Produktübersicht">
          <div className="content-shell">
            {visibleProducts.length === 0 ? (
              <div className="products-empty">
                <h2>Gerade kein Armband online</h2>
                <p>
                  Neue handgefertigte Stücke werden hier gezeigt, sobald sie
                  verfügbar sind.
                </p>
              </div>
            ) : (
              <ProductList
                products={visibleProducts}
                showDetailLinks
                prioritizeFirstImage
                anchor={firstBraceletSet ? { id: braceletSetsAnchor, slug: firstBraceletSet.slug } : undefined}
              />
            )}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
