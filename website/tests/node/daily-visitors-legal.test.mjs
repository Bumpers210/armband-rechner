import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import * as legal from '../../lib/legal-bundles.mjs';
import { assertDailyVisitorsPublication } from '../../lib/daily-visitors-publication.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const candidate = JSON.parse(read('../../content/daily-visitors-legal-v9.json'));
const policy = JSON.parse(read('../../content/daily-visitors-policy.json'));
function loadBundles(enabled = false, target = 'production') {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(read('../../content/legal-bundles.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports, process: { env: { NEXT_PUBLIC_DAILY_VISITORS_ENABLED: enabled ? 'true' : 'false' } }, require(name) {
  if (name === '@/lib/legal-bundles.mjs') return legal;
  if (name === '@/config/site-target') return { siteTarget: { name: target } };
  if (name === '@/content/daily-visitors-legal-v9.json') return { default: candidate };
  throw new Error('Unexpected legal import');
} });
  return exports;
}
const exports = loadBundles();
const previous = JSON.parse(JSON.stringify(exports.cartProductionLegalBundle));

test('Existing local MySQL transition loader still resolves the disabled statistics bundle without database access', () => {
  const runner = read('../../scripts/test-cart-legal-transition.mjs');
  const start = runner.indexOf('  const exports = {};');
  const end = runner.indexOf('  const packageDirectory =', start);
  assert.ok(start >= 0 && end > start);
  // Execute only the real, read-only bundle loader. Never run the fixture setup,
  // package builder, private connection loader, PHP child, or MySQL mutations.
  const loaded = vm.runInNewContext(runner.slice(start, end) + '\nexports;', {
    vm, ts, readFileSync, path, legal,
    websiteRoot: fileURLToPath(new URL('../../', import.meta.url)),
  });
  assert.equal(loaded.getActiveLegalBundle().id, previous.id);
  assert.equal(loaded.cartProductionLegalBundleV7.contentHash, exports.cartProductionLegalBundleV7.contentHash);
});

test('Prepared privacy v9 is immutable and does not activate collection or replace article v8', () => {
  assert.equal(candidate.id, 'cmj-production-legal-2026-11-28-v9');
  assert.equal(candidate.version, 'v9');
  assert.equal(candidate.status, 'approved');
  assert.equal(policy.approval.status, 'confirmed_by_operator');
  assert.equal(policy.status, 'approved');
  assert.equal(policy.operations.midnightProof, 'not_run');
  assert.doesNotThrow(() => legal.validateLegalBundle(candidate, 'production'));
  assert.equal(exports.getActiveLegalBundle().id, previous.id);
  assert.ok(!exports.legalBundlesByTarget.production.some(b => b.id === candidate.id));
  assert.throws(() => assertDailyVisitorsPublication({ enabled: true, target: 'production', policy: { ...policy, status: 'approved_pending_operations' }, bundle: candidate }), /Datenschutzfassung/);
  assert.doesNotThrow(() => assertDailyVisitorsPublication({ enabled: true, target: 'production', policy, bundle: candidate }));
});

test('Old legal snapshots and all non-privacy shop terms are unchanged', () => {
  assert.equal(previous.contentHash, '0854170422bbb0540a14884682b1a9bbbdb352290eb3c02626234d0954b9f079');
  assert.equal(exports.cartProductionLegalBundleV7.contentHash, 'ed7713ce8d6c9f16b320f1376303df7f38c306177793a9c5beeb548b9455d752');
  for (const name of ['terms', 'withdrawal', 'shipping']) {
    assert.deepEqual(candidate.texts[name], previous.texts[name]);
  }
  assert.equal(previous.texts.privacy.flatMap(s => s.paragraphs).filter(p => p === 'Eigene Analyse-, Werbe- oder Newsletter-Cookies setzen wir nicht ein.').length, 1);
  assert.throws(() => legal.assertLegalSnapshotMatchesBundle(legal.legalBundleSnapshot(previous), candidate, 'production'), /Snapshot/);
});

test('New privacy includes the exact approved policy once, without obsolete cookie claim', () => {
  for (const section of policy.sections) {
    const found = candidate.texts.privacy.filter(s => s.heading === section.heading);
    assert.deepEqual(found, [section]);
  }
  const expectedPrevious = previous.texts.privacy.map(section => ({
    ...section,
    paragraphs: section.paragraphs
      .filter(p => p !== 'Eigene Analyse-, Werbe- oder Newsletter-Cookies setzen wir nicht ein.')
      .map(p => p.replace('Wir verwenden nur technisch notwendige Cookies:', 'Für Shop und Checkout verwenden wir technisch notwendige Cookies:')),
  }));
  assert.deepEqual(candidate.texts.privacy, [...expectedPrevious, ...policy.sections]);
  assert.doesNotMatch(JSON.stringify(candidate.texts.privacy), /Wir verwenden nur technisch notwendige Cookies|Eigene Analyse-, Werbe- oder Newsletter-Cookies/);
  assert.doesNotThrow(() => assertDailyVisitorsPublication({ enabled: true, target: 'production', policy: { ...policy, status: 'approved' }, bundle: candidate }));
});

test('New privacy snapshot cannot be silently altered or substituted', () => {
  const changed = structuredClone(candidate);
  changed.texts.privacy.at(-1).paragraphs[0] += ' manipulated';
  assert.throws(() => legal.validateLegalBundle(changed, 'production'), /Hash/);
  assert.notEqual(candidate.contentHash, previous.contentHash);
  assert.equal(candidate.archiveUrl, `/legal-archive/production/${candidate.id}/`);
  assert.doesNotThrow(() => legal.assertLegalSnapshotMatchesBundle(legal.legalBundleSnapshot(candidate), candidate, 'production'));
});

test('Only explicit rollout selects v9; archives retain article v8 and test target stays test-only', () => {
  const enabled = loadBundles(true);
  assert.equal(enabled.getActiveLegalBundle().id, candidate.id);
  assert.deepEqual(Array.from(enabled.legalBundlesByTarget.production, b => b.version), ['v9', 'v8', 'v7', 'v5', 'v4', 'v3']);
  assert.equal(enabled.cartProductionLegalBundle.contentHash, previous.contentHash);
  assert.equal(loadBundles(true, 'test').getActiveLegalBundle().environment, 'test');
  const workflow = read('../../../.github/workflows/deploy-website.yml');
  assert.match(workflow, /NEXT_PUBLIC_DAILY_VISITORS_ENABLED:.*vars\.CARMAJA_DAILY_VISITORS_ENABLED == 'true'/);
  assert.doesNotMatch(workflow, /NEXT_PUBLIC_DAILY_VISITORS_ENABLED:\s*["']true/);
  assert.match(read('../../next.config.ts'), /statisticsPolicy.status !== "approved"/);
});
