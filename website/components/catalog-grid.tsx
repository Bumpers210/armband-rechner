"use client";

import { Children, useState, type ReactNode } from "react";

type Facet = { colors: string[]; size: string; set: boolean };

export function CatalogGrid({ facets, children }: { facets: Facet[]; children: ReactNode }) {
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [sets, setSets] = useState(false);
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
      <div className="catalog-tools" role="group" aria-label="Armbänder filtern">
        <select aria-label="Farbe" value={color} onChange={event => setColor(event.target.value)}>
          <option value="">Alle Farben</option>
          {colors.map(name => <option key={name}>{name}</option>)}
        </select>
        <select aria-label="Perlengröße" value={size} onChange={event => setSize(event.target.value)}>
          <option value="">Perlengröße</option>
          {sizes.map(name => <option key={name}>{name}</option>)}
        </select>
        {facets.some(item => item.set) &&
          <button type="button" aria-pressed={sets} onClick={() => setSets(!sets)}>Nur Sets</button>}
        <span role="status">{filtered.length} von {facets.length} {active && !filtered.length && "· Keine passenden Armbänder"}</span>
        {active && <button className="clear-filters" type="button" onClick={() => {
          setColor(""); setSize(""); setSets(false);
        }}>Alle anzeigen</button>}
      </div>
      <div className="products-grid">{filtered}</div>
    </>
  );
}
