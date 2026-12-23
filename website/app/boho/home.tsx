import Image from "next/image";
import Link from "next/link";
import { ProductList } from "@/components/product-list";
import { braceletSetsAnchor, firstBraceletSet, visibleProducts } from "@/content/products";
import portrait from "./sonnenstein.webp";
import wrist from "./handgelenk.webp";
import { ColorShelf } from "./shelf";
import { siteContent, braceletLabel } from "@/content/site-content";
import { sunstoneHref } from "./sunstone";

export function BohoHome() {
  const favorites = visibleProducts.slice(0, 4);
  const story = siteContent.gallery.items.find(item => item.id === "aqua-weiss");
  return (
    <>
      <section className="boho-hero" aria-labelledby="color-title">
        <div className="boho-spread">
          <div className="boho-copy">
            <svg className="boho-sun" viewBox="0 0 110 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M30 58a25 25 0 0 1 50 0M3 58h14m-8-18 12 5M18 22l13 13M34 11l7 14M55 3v18M75 10l-6 15M92 21 80 34M102 39l-13 6M94 58h12" />
            </svg>
            <h1 id="color-title">Finde deine{" "}<br />
              <em>Farbe.
                <svg viewBox="0 0 174 20" aria-hidden="true"><path fill="currentColor" d="M1 12Q74 0 171 10Q92 6 13 16Z" /></svg>
              </em>
            </h1>
            <p>{`${braceletLabel}. Welcher Farbton passt zu dir?`}</p>
            <Link href="/armbaender/" className="boho-cta">Alle Armbänder <span aria-hidden="true">→</span></Link>
          </div>
          <Link className="boho-collage" href={sunstoneHref} prefetch={false}
            aria-label={sunstoneHref === "/armbaender/" ? "Alle Armbänder ansehen" : "Sonnenstein-Armband im Detail ansehen"}>
            <Image className="boho-arch" src={portrait} alt="Sonnenstein-Armband mit kupferfarbenen Zwischenperlen" fetchPriority="high" loading="eager" />
            <figure className="boho-print">
              <Image src={wrist} alt="Das Armband am Handgelenk" loading="eager" />
              <figcaption>Sonnenstein <span aria-hidden="true">↗</span></figcaption>
            </figure>
            <svg className="boho-sprig" viewBox="0 0 100 130" aria-hidden="true" fill="currentColor">
              <path d="M13 125C45 70 66 66 78 21C70 66 43 76 16 127Z" />
              <path d="M72 42Q69 12 91 2Q91 22 72 42M59 66Q68 35 40 22Q38 46 59 66M61 65Q74 42 100 45Q82 65 61 65M39 91Q45 57 16 49Q17 74 39 91M37 94Q54 69 84 78Q65 97 37 94M21 115Q26 90 2 79Q3 99 21 115M21 117Q50 96 65 113Q44 124 21 117" />
            </svg>
          </Link>
        </div>
        <svg className="boho-wave" viewBox="0 0 1000 36" preserveAspectRatio="none" aria-hidden="true">
          <path fill="currentColor" d="M0 12C170 58 340 -10 502 11S860 32 1000 3V36H0Z" />
        </svg>
      </section>
      <ColorShelf count={favorites.length}>
        {favorites.length ? <ProductList products={favorites} headingLevel="h3" />
          : <p>Hier findest du bald neue Armbänder.</p>}
      </ColorShelf>
      {firstBraceletSet && <p className="content-shell"><Link href={`/armbaender/#${braceletSetsAnchor}`}>Armband-Sets für Erwachsene und Kinder</Link></p>}
      <aside className="boho-story" aria-labelledby="story-title">
        <div className="content-shell">
          {story && <Image src={story.image.src} alt="Armband aus Amazonit und Lavastein auf Holz."
            width={story.image.width} height={story.image.height} loading="lazy" />}
          <div>
            <p className="v2-eyebrow">{siteContent.gallery.eyebrow}</p>
            <h2 id="story-title">Alles begann mit einer Schatztruhe.</h2>
            <p>Als Kind nannte ich meine Kiste voller Halbedelsteine „Schatztruhe“.
              Bis heute bleibe ich manchmal an einer einzigen Perle hängen –
              an ihrer Farbe oder an einer besonderen Maserung.</p>
            <Link href="/ueber-mich/">Meine Geschichte <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </aside>
    </>
  );
}
