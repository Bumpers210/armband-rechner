"use client";

import { Children, useLayoutEffect, useState, type ReactNode } from "react";

type Facet = { colors: string[]; size: string; set: boolean };

const empty = { color: "", size: "", sets: false };

export function CatalogGrid({ facets, children, setsAnchor }: {
  facets: Facet[]; children: ReactNode; setsAnchor?: string;
}) {
  const [filters, setFilters] = useState(empty);
  const { color, size, sets } = filters;
  const hasSets = facets.some(item => item.set);
  useLayoutEffect(() => {
    function restore() {
      const { searchParams, hash } = new URL(window.location.href);
      const color = searchParams.get("farbe") ?? "";
      const size = searchParams.get("perlen") ?? "";
      setFilters({
        color: facets.some(item => item.colors.includes(color)) ? color : "",
        size: facets.some(item => item.size === size) ? size : "",
        sets: hasSets && (searchParams.get("sets") === "1" || (!!setsAnchor && hash === "#" + setsAnchor)),
      });
    }
    restore();
    const events = ["popstate", "pageshow", "hashchange"];
    events.forEach(event => window.addEventListener(event, restore));
    return () => events.forEach(event => window.removeEventListener(event, restore));
  }, [facets, hasSets, setsAnchor]);

  function update(change: Partial<typeof empty>) {
    const next = { ...filters, ...change };
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries({
      farbe: next.color, perlen: next.size, sets: next.sets ? "1" : "",
    })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (setsAnchor && url.hash === "#" + setsAnchor) url.hash = "";
    window.history.replaceState(null, "", url.href);
    setFilters(next);
  }
  const colors = [...new Set(facets.flatMap(item => item.colors))].sort((a,b) => a.localeCompare(b, "de"));
  const sizes = [...new Set(facets.map(item => item.size))]
    .sort((a,b) => a.localeCompare(b, "de", { numeric: true }));
  const filtered = Children.toArray(children).filter((_, index) => {
    const item = facets[index];
    return (!color || item.colors.includes(color)) && (!size || size === item.size) && (!sets || item.set);
  });
  const active = color || size || sets;
  return (
    <>
      <div className="catalog-tools" id={setsAnchor} role="group" aria-label="Armbänder filtern">
        <select autoComplete="off" aria-label="Farbe" value={color} onChange={event => update({ color: event.target.value })}>
          <option value="">Alle Farben</option>
          {colors.map(name => <option key={name}>{name}</option>)}
        </select>
        <select autoComplete="off" aria-label="Perlengröße" value={size} onChange={event => update({ size: event.target.value })}>
          <option value="">Perlengröße</option>
          {sizes.map(name => <option key={name}>{name}</option>)}
        </select>
        {hasSets &&
          <button type="button" aria-pressed={sets} onClick={() => update({ sets: !sets })}>Nur Sets</button>}
        <span role="status">{filtered.length} von {facets.length} {active && !filtered.length && "· Keine passenden Armbänder"}</span>
        {active && <button className="clear-filters" type="button" onClick={() => update(empty)}>Alle anzeigen</button>}
      </div>
      <div className="products-grid">{filtered}</div>
    </>
  );
}
