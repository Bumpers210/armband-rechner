import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import jsx from "react/jsx-runtime";
import ts from "typescript";

test("Katalog: Filter kombinieren, Set-Auswahl, Leerstand und unveränderte Reihenfolge", () => {
  const values = [];
  let cursor = 0;
  const react = { Children: React.Children, useState(initial) {
    const key = cursor++;
    values[key] ??= initial;
    return [values[key], next => { values[key] = next; }];
  }};
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL("../../components/catalog-grid.tsx", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require(name) {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return jsx;
    throw new Error("Unbekannter Import");
  } });
  const facets = [
    { colors: ["Rosa"], size: "8 mm", set: false },
    { colors: ["Blau"], size: "8 mm", set: true },
    { colors: ["Blau"], size: "6 mm", set: false },
    { colors: [], size: "6 mm", set: false },
  ];
  const render = () => {
    cursor = 0;
    const [bar, grid] = exports.CatalogGrid({ facets, children: ["R", "B", "A", "X"] }).props.children;
    const controls = React.Children.toArray(bar.props.children);
    return { result: grid.props.children.join(""), select(label,value) {
      controls.find(c => c.props["aria-label"] === label).props.onChange({ target: { value } });
    }, click(label) { controls.find(c => c.props.children === label).props.onClick(); },
    hasSets: controls.some(c => c.props.children === "Nur Sets") };
  };
  assert.equal(render().result, "RBAX");
  render().select("Farbe", "Blau");
  assert.equal(render().result, "BA");
  render().click("Nur Sets");
  assert.equal(render().result, "B");
  render().select("Perlengröße", "6 mm");
  assert.equal(render().result, "");
  render().click("Alle anzeigen");
  assert.equal(render().result, "RBAX");
  facets[1].set = false;
  assert.equal(render().hasSets, false);
});
