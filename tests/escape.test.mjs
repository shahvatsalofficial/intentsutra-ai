import test from 'node:test';
import assert from 'node:assert/strict';
import {mdCell} from '../packages/core/common.mjs';

test('markdown cell text cannot break out of its table cell', () => {
  assert.equal(mdCell(String.raw`a\|b`), String.raw`a\\\|b`);
  assert.equal(mdCell('x|y\r\nz'), String.raw`x\|y z`);
  assert.equal(mdCell('end\\'), 'end\\\\');
  assert.equal(mdCell(undefined), '');
});
