import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeOptions } from '../src/utils/parse.ts';

test('reading labels without keys remain selectable and survive review', () => {
  const labels = ['TRUE', 'FALSE', 'NOT GIVEN'];
  const options = decodeOptions(JSON.stringify(labels.map(text => ({ key: '', text }))));
  assert.deepEqual(options, labels.map(key => ({ key, text: '' })));
});

test('keeps explicit keys and ignores malformed options', () => {
  const option = { key: 'A', text: 'FALSE' };
  assert.deepEqual(decodeOptions(JSON.stringify([null, {}, option])), [option]);
  assert.deepEqual(decodeOptions('not JSON'), []);
});
