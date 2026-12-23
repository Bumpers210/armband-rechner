"use client";

/* oxlint-disable nextjs/no-img-element -- Static prebuilt sources need no runtime image optimizer. */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import type { ProductImage } from "@/content/products";

type ProductImageGalleryProps = {
  images: ProductImage[];
  productName: string;
  prioritize?: boolean;
} & ({ variant: "card"; href: string } | { variant: "detail"; href?: never });

function ProductPreview({ image, variant, prioritize }: {
  image: ProductImage;
  variant: "card" | "detail";
  prioritize: boolean;
}) {
  const sourceSet = (previews: Record<number, string> | undefined) => {
    const candidates = new Map<number, string>();
    for (const [edge, url] of Object.entries(previews ?? {})) {
      const scale = Math.min(1, Number(edge) / Math.max(image.width, image.height));
      candidates.set(Math.max(1, Math.round(image.width * scale)), url);
    }
    return Array.from(candidates, ([width, url]) => url + " " + width + "w").join(", ");
  };
  const srcSet = sourceSet(image.previews);
  const webpSrcSet = sourceSet(image.webpPreviews);
  // Native lazy loading may fetch several screens ahead. Only defer secondary
  // cards; the detail image, first catalogue image and zoom stay full quality.
  // The picture wrapper uses display: contents and has no observable box.
  const previewRef = useRef<HTMLImageElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const thumbnail = variant === "card" && !prioritize && image.webpPreviews?.[240];
  useEffect(() => {
    if (!thumbnail || nearViewport || !previewRef.current) return;
    if (!("IntersectionObserver" in window)) {
      const frame = requestAnimationFrame(() => setNearViewport(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNearViewport(true);
    }, { rootMargin: "200px 0px" });
    observer.observe(previewRef.current);
    return () => observer.disconnect();
  }, [thumbnail, nearViewport]);
  const sizes = variant === "card"
    ? "(min-width: 80rem) 18rem, (min-width: 64rem) 23vw, (min-width: 48rem) 30vw, calc(46vw - .4rem)"
    : "(min-width: 76rem) 36rem, (min-width: 48rem) 52vw, calc(100vw - 2rem)";
  return <picture className="responsive-picture">
    {thumbnail && !nearViewport ? (
      <source type="image/webp" media="(width < 48rem) and (scripting: enabled)" srcSet={thumbnail} />
    ) : null}
    {webpSrcSet ? <source type="image/webp" srcSet={webpSrcSet} sizes={sizes} /> : null}
    <img
      ref={previewRef}
      src={image.previews?.[variant === "card" ? 640 : 1200] ?? image.src}
      alt={image.alt} width={image.width} height={image.height}
      srcSet={srcSet || undefined} sizes={srcSet ? sizes : undefined}
      loading={prioritize ? "eager" : "lazy"}
      fetchPriority={prioritize ? "high" : undefined} decoding="async"
      className={"product-" + variant + "-image"}
    />
  </picture>;
}

function adjacentIndex(
  current: number,
  imageCount: number,
  direction: -1 | 1,
): number {
  return (current + direction + imageCount) % imageCount;
}

export function ProductImageGallery({
  images,
  productName,
  variant,
  href,
  prioritize = false,
}: ProductImageGalleryProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const dialogTitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastTriggerIndex = useRef(0);
  const isOpen = activeIndex !== null;

  const openLightbox = useCallback((index: number) => {
    lastTriggerIndex.current = index;
    setActiveIndex(index);
  }, []);

  const closeLightbox = useCallback(() => {
    setActiveIndex(null);
    window.requestAnimationFrame(() => {
      triggerRefs.current[lastTriggerIndex.current]?.focus({ preventScroll: true });
    });
  }, []);

  const showAdjacentImage = useCallback(
    (direction: -1 | 1) => {
      setActiveIndex((current) =>
        current === null
          ? null
          : adjacentIndex(current, images.length, direction),
      );
    },
    [images.length],
  );

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeLightbox();
        return;
      }

      if (event.key === "ArrowLeft" && images.length > 1) {
        event.preventDefault();
        showAdjacentImage(-1);
        return;
      }

      if (event.key === "ArrowRight" && images.length > 1) {
        event.preventDefault();
        showAdjacentImage(1);
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          "button:not([disabled])",
        ) ?? [],
      );

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable.at(-1);

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [
    closeLightbox,
    images.length,
    isOpen,
    showAdjacentImage,
  ]);

  if (images.length === 0) {
    return null;
  }

  const mainImage = images.find((image) => image.isMain) ?? images[0];
  const mainIndex = images.indexOf(mainImage);
  const activeImage = activeIndex === null ? null : images[activeIndex];

  const lightbox =
    activeImage && typeof document !== "undefined"
      ? createPortal(
          <div
            className="product-lightbox-backdrop"
            data-lightbox-backdrop
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                closeLightbox();
              }
            }}
          >
            <div
              ref={dialogRef}
              className="product-lightbox"
              role="dialog"
              aria-modal="true"
              aria-labelledby={dialogTitleId}
              data-lightbox-dialog
            >
              <h2 id={dialogTitleId} className="sr-only">
                Großansicht: {productName}
              </h2>
              <button
                ref={closeButtonRef}
                type="button"
                className="product-lightbox-close"
                onClick={closeLightbox}
                data-lightbox-close
              >
                Schließen
              </button>

              <div className="product-lightbox-stage">
                {images.length > 1 ? (
                  <button
                    type="button"
                    className="product-lightbox-arrow product-lightbox-arrow--previous"
                    onClick={() => showAdjacentImage(-1)}
                    aria-label="Vorheriges Bild"
                    data-lightbox-previous
                  >
                    <span aria-hidden="true">‹</span>
                  </button>
                ) : null}

                <figure className="product-lightbox-figure">
                  <img
                    src={activeImage.src}
                    alt={activeImage.alt}
                    width={activeImage.width}
                    height={activeImage.height}
                    sizes="100vw"
                    className="product-lightbox-image"
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                  />
                  <figcaption aria-live="polite">
                    Bild {images.indexOf(activeImage) + 1} von {images.length}
                  </figcaption>
                </figure>

                {images.length > 1 ? (
                  <button
                    type="button"
                    className="product-lightbox-arrow product-lightbox-arrow--next"
                    onClick={() => showAdjacentImage(1)}
                    aria-label="Nächstes Bild"
                    data-lightbox-next
                  >
                    <span aria-hidden="true">›</span>
                  </button>
                ) : null}
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  if (variant === "card") {
    return (
      <>
        <div className="product-card-media">
          <a className="card-photo" href={href} aria-label={productName + " ansehen"}>
            <ProductPreview image={mainImage} variant="card" prioritize={prioritize} />
            {images.length > 1 && <span className="product-card-image-count">{images.length} Bilder</span>}
          </a>
          <button type="button" className="card-zoom"
            ref={(element) => { triggerRefs.current[mainIndex] = element; }}
            onClick={() => openLightbox(mainIndex)} aria-label={mainImage.alt + " vergrößern"}
            data-lightbox-open={mainIndex}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>
            </svg>
          </button>
        </div>
        {lightbox}
      </>
    );
  }

  return (
    <>
      <div className="product-detail-gallery">
        <button
          ref={(element) => {
            triggerRefs.current[mainIndex] = element;
          }}
          type="button"
          className="product-detail-image-trigger"
          onClick={() => openLightbox(mainIndex)}
          aria-label={`${mainImage.alt} vergrößern`}
          data-lightbox-open={mainIndex}
        >
          <ProductPreview image={mainImage} variant="detail" prioritize />
        </button>

        {images.length > 1 ? (
          <div className="product-detail-thumbs" aria-label="Weitere Fotos">
            {images
              .map((image, index) => ({ image, index }))
              .filter(({ index }) => index !== mainIndex)
              .map(({ image, index }) => (
                <button
                  ref={(element) => {
                    triggerRefs.current[index] = element;
                  }}
                  key={image.src}
                  type="button"
                  className="product-detail-thumb-trigger"
                  onClick={() => openLightbox(index)}
                  aria-label={`${image.alt} vergrößern`}
                  data-lightbox-open={index}
                >
                  <img
                    src={image.previews?.[240] ?? image.src}
                    alt={image.alt}
                    width={image.width}
                    height={image.height}
                    sizes="8rem"
                    loading="lazy"
                    decoding="async"
                    className="product-detail-thumb"
                  />
                </button>
              ))}
          </div>
        ) : null}
      </div>
      {lightbox}
    </>
  );
}
