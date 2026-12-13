// The core (contract, pagination, idempotency, index) must not know about any
// implementation, and the library must not reach into the app or load `pg`:
// everything it needs is injected. This test fails the build if that breaks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(import.meta.dirname, '..', 'src');
const CORE = ['contract.ts', 'pagination.ts', 'idempotency.ts', 'index.ts'];

const importsOf = (file: string): string[] =>
  [...fs.readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map(
    (m) => m[1]!
  );

const allFiles = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? allFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]
    );

test('core modules do not import any implementation', () => {
  for (const name of CORE) {
    for (const spec of importsOf(path.join(SRC, name))) {
      assert.ok(!/postgres|memory/.test(spec), `${name} imports ${spec}`);
    }
  }
});

test('implementations do not import each other', () => {
  for (const [impl, other] of [
    ['postgres', 'memory'],
    ['memory', 'postgres'],
  ] as const) {
    for (const file of allFiles(path.join(SRC, impl))) {
      for (const spec of importsOf(file)) {
        assert.ok(!spec.includes(other), `${impl} imports ${spec}`);
      }
    }
  }
});

test('the library imports nothing outside itself except node: builtins', () => {
  for (const file of allFiles(SRC)) {
    for (const spec of importsOf(file)) {
      const local = spec.startsWith('.');
      const resolved = local ? path.resolve(path.dirname(file), spec) : '';
      assert.ok(
        spec.startsWith('node:') || (local && resolved.startsWith(SRC)),
        `${path.relative(SRC, file)} imports ${spec} (pg, the app's pool or logger must be injected)`
      );
    }
  }
});
