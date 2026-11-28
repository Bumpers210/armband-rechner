import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import * as legal from '../lib/legal-bundles.mjs';
import { buildPackage, verifyPackage, websiteRoot } from './prepare-production-cart-package.mjs';

if (process.argv[2] !== '--local-mysql') throw new Error('Explicit isolated local MySQL fixture required');
const temp = realpathSync(os.tmpdir());
const root = mkdtempSync(path.join(temp, 'carmaja-legal-v8-package-'));
try {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(path.join(websiteRoot, 'content/legal-bundles.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, process: { env: { NEXT_PUBLIC_DAILY_VISITORS_ENABLED: 'false' } }, require(name) {
    if (name === '@/lib/legal-bundles.mjs') return legal;
    if (name === '@/config/site-target') return { siteTarget: { name: 'production' } };
    if (name === '@/content/daily-visitors-legal-v9.json') return { default: JSON.parse(readFileSync(path.join(websiteRoot, 'content/daily-visitors-legal-v9.json'), 'utf8')) };
    throw new Error('Unexpected legal dependency');
  } });
  const packageDirectory = path.join(root, 'package');
  buildPackage(packageDirectory);
  verifyPackage(packageDirectory);
  const previous = path.join(root, 'previous-v7.json');
  writeFileSync(previous, JSON.stringify(exports.cartProductionLegalBundleV7));
  const result = execFileSync(process.env.CARMAJA_TEST_PHP ?? 'php', ['-d', 'extension=pdo_mysql', '-d', 'extension=openssl',
    path.join(websiteRoot, 'tests/mysql/cart-legal-transition.php'), packageDirectory, previous], {
    cwd: websiteRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  process.stdout.write(result);
} catch (error) {
  if (typeof error.stdout === 'string') process.stdout.write(error.stdout);
  if (typeof error.stderr === 'string') process.stderr.write(error.stderr);
  process.exitCode = 1;
} finally {
  // Only delete this mkdtemp-created, resolved package fixture under the OS temp directory.
  const resolved = realpathSync(root);
  if (path.dirname(resolved) !== temp || !path.basename(resolved).startsWith('carmaja-legal-v8-package-')) {
    throw new Error('Unsafe temporary package cleanup path');
  }
  rmSync(resolved, { recursive: true });
}
