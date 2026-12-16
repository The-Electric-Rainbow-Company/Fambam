import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

test('the private GEDCOM checker prints warning line numbers, never malformed line text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fambam-check-'));
  try {
    const file = join(dir, 'synthetic.ged');
    const input = [
      '0 HEAD',
      '1 GEDC',
      '2 VERS 5.5.1',
      '1 CHAR UTF-8',
      '0 @I1@ INDI',
      '1 NAME Invented /Person/',
      '1 NOTE Synthetic note',
      'SYNTHETIC_PRIVATE_A\u2028SYNTHETIC_PRIVATE_B',
      'SYNTHETIC_PRIVATE_C\u2029SYNTHETIC_PRIVATE_D',
      'SYNTHETIC_PRIVATE_E "quoted text"',
      '0 TRLR',
      '',
    ].join('\n');
    writeFileSync(file, input, 'utf8');
    const checker = fileURLToPath(new URL('../tools/check-gedcom.js', import.meta.url));
    const run = spawnSync(process.execPath, [checker, file], { encoding: 'utf8' });
    assert.ifError(run.error);
    assert.equal(run.status, 0);
    assert.equal(run.stderr, '');
    assert.doesNotMatch(run.stdout, /SYNTHETIC_PRIVATE_|Invented|Synthetic note|quoted text/);
    assert.deepEqual(run.stdout.split('\n').filter(line => line.startsWith('warning:')),
      ['warning: line 8', 'warning: line 9', 'warning: line 10']);
    assert.match(run.stdout, /invalid lines kept verbatim: 3/);
    assert.match(run.stdout, /round trip \(untouched export\): BYTE-IDENTICAL/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
