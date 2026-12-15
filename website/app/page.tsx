import type { Metadata } from "next";
import siteImages from "@/content/site-image-previews.json";
import Link from "next/link";

import { CelestialOrnament } from "@/components/celestial-ornament";
import { JsonLd } from "@/components/json-ld";
import { merchantOrganizationStructuredData } from "@/lib/merchant-policies";
import { ProductList } from "@/components/product-list";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { braceletSetsAnchor, firstBraceletSet, visibleProducts } from "@/content/products";
import { siteContent } from "@/content/site-content";
import styles from "./advent.module.css";
import adventStillleben from "./advent-stillleben.webp";
import mobileStillleben from "./advent-stillleben-mobile.webp";

export const metadata: Metadata = {
  title: {
    absolute: "Handgefertigte Edelsteinarmbänder | Carmaja-Perlen",
  },
  description: siteContent.metadata.description,
  alternates: {
    canonical: "/",
  },
};

export default function Home() {
  const organizationJsonLd = merchantOrganizationStructuredData();
  // Match the tableau's 9% side padding, 83% frame and frame padding.
  // The old 68vw hint crossed the 480px source boundary on common mobile DPRs.
  const heroSizes = "(min-width: 75rem) min(28.5rem, calc(35.34vw - 1.5rem)), (min-width: 48rem) 33.34vw, (min-width: 40rem) 66.06vw, calc(68.06vw - .8rem)";

  return (
    <div className="v2-page">
      {organizationJsonLd ? <JsonLd data={organizationJsonLd} /> : null}
      <SiteHeader />

      <main id="main-content">
        <section className={styles.hero} aria-labelledby="advent-season">
          <link rel="preload" as="image" type="image/webp" media="(width < 48rem)" href={mobileStillleben.src} fetchPriority="high" />
          <link rel="preload" as="image" type="image/webp" media="(width >= 48rem)" href={adventStillleben.src} fetchPriority="high" />
          <link rel="preload" as="image" type="image/webp" href={siteImages.hero.preloadSrc}
            imageSrcSet={siteImages.hero.webpSrcSet} imageSizes={heroSizes} fetchPriority="high" />
          <div className={styles.spread}>
            <div className={styles.message}>
              <p className={styles.season} id="advent-season">Weihnachten bei Carmaja-Perlen</p>
              <h1>
                Kleine Perlen,<br />
                <em>große Freude.</em>
              </h1>
              <p className={styles.description}>
                Handgefertigte Edelsteinarmbänder für den Gabentisch und für
                all die Tage danach.
              </p>
              <Link className={styles.discover} href="/armbaender/">
                Armbänder entdecken <span aria-hidden="true">→</span>
              </Link>
            </div>
            <div className={styles.tableau}>
              <figure className={styles.portrait}>
                <picture className="responsive-picture">
                  <source type="image/webp" srcSet={siteImages.hero.webpSrcSet} sizes={heroSizes} />
                  {/* oxlint-disable-next-line nextjs/no-img-element -- Prebuilt sources preserve the static hero layout without client image code. */}
                  <img src={siteContent.hero.image.src} alt={siteContent.hero.image.alt}
                    decoding="async" loading="eager" fetchPriority="high"
                    width={siteContent.hero.image.width} height={siteContent.hero.image.height} />
                </picture>
                <figcaption>Dunkelrote Perlen mit goldfarbenen Akzenten</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className={`v2-products-teaser ${styles.selection}`}>
          <div className="content-shell">
            <div className="v2-section-heading">
              <div>
                <h2>Geschenkideen aus Naturstein</h2>
              </div>
              <p>
                Du hast ein Armband ins Auge gefasst? So findest du die{" "}
                <Link className="v2-text-link" href="/armbandgroesse/">
                  passende Armbandgröße
                </Link>.
              </p>
            </div>
            {visibleProducts.length > 0 ? (
              <ProductList
                products={visibleProducts.slice(0, 3)}
                headingLevel="h3"
              />
            ) : (
              <p className="products-empty">
                Neue handgefertigte Stücke werden hier gezeigt, sobald sie
                verfügbar sind.
              </p>
            )}
            <p className="v2-section-action">
              <Link className="v2-button v2-button--outline" href="/armbaender/">
                Alle Armbänder ansehen
              </Link>
              {firstBraceletSet ? (
                <Link className="v2-text-link" href={`/armbaender/#${braceletSetsAnchor}`}>
                  Armband-Sets für Erwachsene und Kinder
                </Link>
              ) : null}
            </p>
          </div>
        </section>

        <section className="v2-introduction" aria-label="Über Carmaja-Perlen">
          <div className="v2-section-ornament"><CelestialOrnament /></div>
          <div className="content-shell v2-introduction-grid">
            <p className="v2-introduction-statement">{siteContent.statement}</p>
            <div className="v2-introduction-copy">
              <p>{siteContent.introduction}</p>
              <Link className="v2-text-link" href="/ueber-mich/">
                Mehr über Carmaja-Perlen
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
