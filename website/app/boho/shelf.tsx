"use client";
import Link from "next/link";
import { useRef, type ReactNode } from "react";

export function ColorShelf({ children, count }: { children: ReactNode; count: number }) {
  const shelf = useRef<HTMLDivElement>(null);
  function move(direction: number) {
    const row = shelf.current?.querySelector(".products-grid");
    if (!row) return;
    const step = row.children[1].getBoundingClientRect().left - row.children[0].getBoundingClientRect().left;
    const end = row.scrollWidth - row.clientWidth;
    const offset = row.scrollLeft + step * direction;
    row.scrollTo({
      left: offset < -1 ? end : offset > end + 1 ? 0 : offset,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  return (
    <section className="boho-shelf content-shell" aria-labelledby="color-shelf">
      <div className="boho-row">
        <h2 id="color-shelf">Lieblingsfarben</h2>
        {count > 2 && <div className="boho-controls">
          <button type="button" aria-controls="favorites" aria-label="Vorheriges Armband" onClick={() => move(-1)}>←</button>
          <button type="button" aria-controls="favorites" aria-label="Nächstes Armband" onClick={() => move(1)}>→</button>
        </div>}
      </div>
      <div id="favorites" ref={shelf}>{children}</div>
      <Link href="/armbaender/" className="boho-all">Alle ansehen <span aria-hidden="true">→</span></Link>
    </section>
  );
}
