import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import * as legal from '../../lib/legal-bundles.mjs';

function bundles(target = 'test') {
  const source = readFileSync(new URL('../../content/legal-bundles.ts', import.meta.url), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, process: { env: { NEXT_PUBLIC_DAILY_VISITORS_ENABLED: 'false' } }, require(name) {
    if (name === '@/lib/legal-bundles.mjs') return legal;
    if (name === '@/config/site-target') return { siteTarget: { name: target } };
    if (name === '@/content/daily-visitors-legal-v9.json') return { default: JSON.parse(readFileSync(new URL('../../content/daily-visitors-legal-v9.json', import.meta.url), 'utf8')) };
    throw new Error('Unexpected import');
  } });
  return exports;
}

test('Neue Testfassung bindet zehn insgesamt und einmalig 270 Cent', () => {
  const content = bundles();
  const bundle = content.getActiveLegalBundle();
  assert.equal(bundle.id, 'cmj-test-legal-2026-10-25-v4');
  assert.equal(bundle.status, 'test_only');
  assert.equal(bundle, content.cartTestLegalBundle);
  assert.doesNotThrow(() => legal.assertCheckoutLegalBundle(bundle, 'test'));
  assert.match(JSON.stringify(bundle.texts.terms), /insgesamt höchstens 10.*über alle Positionen und Mengen zusammen/);
  assert.match(JSON.stringify(bundle.texts.terms), /nicht automatisch gekürzt oder aufgeteilt/);
  assert.match(JSON.stringify(bundle.texts.shipping), /einmalig 2,70 € je Bestellung mit insgesamt höchstens 10/);
});

test('Historische Bundles und bisheriger Entwurf behalten ihren exakten Hash', () => {
  const content = bundles();
  // Public legal content hashes captured before adding the new limit version.
  const expected = {
    testLegalBundle: 'cfb95b9069c591902fda3f597b73f4ec4df2e87013dc58b6c2fade2bca79066b',
    productionLegalBundle: '8e746053e1f0032694ff331a420d93cc9d5f0727cf83ec299393a8764c77e04e',
    productionLegalBundleV4: '0bc420ad6dd574ae0005d63f9e6c494d6db18a71b4a9f294314209f0b4dea9f1',
    productionLegalBundleV5: 'dd37346635df45d48b9789484940942783606946ceec7ff3eed3e4173f1aef49',
    cartTestLegalBundleV3: 'e532de654730b2e4d1db9432c78f40f7b51a1c28517e3559d34dcb885fd05339',
    cartProductionLegalDraftV6: 'd4a6b48ee3c2ac3ad24809fd90772bafbd63bbff71b8dc70ddff4da892326a73',
  };
  for (const [name, hash] of Object.entries(expected)) {
    assert.equal(content[name].contentHash, hash, name);
    assert.doesNotThrow(() => legal.validateLegalBundle(content[name], content[name].environment));
  }
});

test('Artikel-Folgefassung bindet v8 lokal und erhaelt v7 unveraendert im Archiv', () => {
  const content = bundles('production');
  const draft = content.cartArticleUnitLegalDraftV8;
  const active = content.getActiveLegalBundle();
  assert.equal(draft.id, 'cmj-production-legal-2026-11-28-v8');
  assert.equal(draft.status, 'awaiting_external_approval');
  assert.doesNotThrow(() => legal.validateLegalBundle(draft, 'production'));
  assert.throws(() => legal.assertCheckoutLegalBundle(draft, 'production'), /nicht freigegeben/);
  assert.equal(content.cartProductionLegalBundleV7.contentHash, 'ed7713ce8d6c9f16b320f1376303df7f38c306177793a9c5beeb548b9455d752');
  assert.equal(active.id, draft.id);
  assert.equal(active.contentHash, '0854170422bbb0540a14884682b1a9bbbdb352290eb3c02626234d0954b9f079');
  assert.equal(active.status, 'approved');
  assert.doesNotThrow(() => legal.assertCheckoutLegalBundle(active, 'production'));
  assert.deepEqual(active.texts, draft.texts);
  assert.ok(content.legalBundlesByTarget.production.includes(content.cartProductionLegalBundleV7));
  assert.ok(!content.legalBundlesByTarget.production.includes(draft));
  assert.deepEqual(draft.texts.privacy, active.texts.privacy);
  assert.deepEqual(draft.texts.withdrawal, active.texts.withdrawal);
  const terms = JSON.stringify(draft.texts.terms);
  const shipping = JSON.stringify(draft.texts.shipping);
  assert.match(terms, /höchstens 10 Artikel/);
  assert.match(terms, /Ein Set zählt als ein Artikel/);
  assert.match(shipping, /2,70 € je Bestellung mit insgesamt höchstens 10 Artikeln/);
  assert.match(shipping, /Ein Set zählt als ein Artikel/);
  assert.doesNotMatch(terms + shipping, /10 Armbänder/);
  assert.notEqual(draft.contentHash, active.contentHash);
});

test('Testarchiv erhaelt v3 neben der neuen v4 ohne Produktionsfassungen', () => {
  const content = bundles();
  assert.deepEqual(Array.from(content.legalBundlesByTarget.test, b => b.version), ['v4', 'v3', 'v2']);
  for (const bundle of content.legalBundlesByTarget.test) {
    assert.equal(bundle.environment, 'test');
    assert.equal(bundle.archiveUrl, `/legal-archive/test/${bundle.id}/`);
  }
});

test('Freigegebene v7-Texte werden mit neuem technischen Hash produktiv gebunden', () => {
  const content = bundles('production');
  const draft = content.cartProductionLegalDraft;
  assert.equal(draft.id, 'cmj-production-legal-2026-10-25-v7');
  assert.equal(draft.status, 'awaiting_external_approval');
  assert.throws(() => legal.assertCheckoutLegalBundle(draft, 'production'), /nicht freigegeben/);
  const approved = content.cartProductionLegalBundleV7;
  assert.equal(draft.contentHash, '55b56a713077bf4697341392d1676c57667a198d371ab8e6f39b03e75a6c6501');
  assert.notEqual(content.getActiveLegalBundle(), approved);
  assert.deepEqual(approved.texts, draft.texts);
  assert.equal(approved.id, draft.id);
  assert.notEqual(approved.contentHash, draft.contentHash);
  assert.equal(approved.status, 'approved');
  assert.doesNotThrow(() => legal.assertCheckoutLegalBundle(approved, 'production'));
  assert.ok(!content.legalBundlesByTarget.production.includes(draft));
  assert.match(JSON.stringify(draft.texts.terms), /insgesamt höchstens 10/);
  assert.match(JSON.stringify(draft.texts.shipping), /einmalig 2,70 € je Bestellung mit insgesamt höchstens 10/);
});

test('Nur Mengengrenze aendert sich, Zahlungs-, Datenschutz- und Widerrufsvertrag bleiben', () => {
  const content = bundles();
  for (const [newBundle, oldBundle] of [
    [content.cartTestLegalBundle, content.cartTestLegalBundleV3],
    [content.cartProductionLegalDraft, content.cartProductionLegalDraftV6],
  ]) {
    assert.deepEqual(newBundle.texts.privacy, oldBundle.texts.privacy);
    assert.deepEqual(newBundle.texts.withdrawal, oldBundle.texts.withdrawal);
    const oldTerms = oldBundle.texts.terms.flatMap(s => s.paragraphs);
    const newTerms = newBundle.texts.terms.flatMap(s => s.paragraphs);
    assert.ok(oldTerms.every(text => newTerms.includes(text)));
    assert.equal(newTerms.length, oldTerms.length + 1);
    const paymentBefore = oldBundle.texts.shipping.find(s => s.heading === 'Zahlung');
    if (paymentBefore) assert.deepEqual(newBundle.texts.shipping.find(s => s.heading === 'Zahlung'), paymentBefore);
  }
});

test('Neue Legal-Snapshots sind deterministisch und nicht gegen v3 austauschbar', () => {
  const content = bundles();
  const current = content.cartTestLegalBundle;
  const snapshot = legal.legalBundleSnapshot(current);
  assert.equal(current.contentHash, bundles().cartTestLegalBundle.contentHash);
  assert.doesNotThrow(() => legal.assertLegalSnapshotMatchesBundle(snapshot, current, 'test'));
  assert.throws(() => legal.assertLegalSnapshotMatchesBundle(snapshot, content.cartTestLegalBundleV3, 'test'), /Snapshot/);
});

test('Privater MySQL-Grenznachweis ist restore-only und an dieselbe neue Testfassung gebunden', () => {
  const source = readFileSync(new URL('../../scripts/cart-limit-mysql-test.php', import.meta.url), 'utf8');
  assert.ok(source.includes(bundles().cartTestLegalBundle.id));
  assert.match(source, /cart_probe_connect\(\$config\['restore'\], \$config\)/);
  assert.match(source, /cart_probe_empty\(\$pdo\)/);
  assert.match(source, /finally[\s\S]*cart_ui_cleanup\(\)/);
  assert.match(source, /cart_ui_protected\(\) === \$protected/);
  assert.doesNotMatch(source, /cart_ui_init\(|cart_probe_main\(|new Stripe|curl_exec\(/);
});
