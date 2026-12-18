import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmation } from '../src/features/uploads/selection.ts';

test('untouched and empty previews preserve full import', () => {
  assert.deepEqual(confirmation([]), { confirmed: true });
  assert.deepEqual(confirmation([{ selected: true, title: ' ', groups: [true] }]), { confirmed: true });
});

test('partial import keeps original part and group indices', () => {
  const body = confirmation([
    { selected: false, title: '', groups: [true] },
    { selected: true, title: ' Passage 2 ', groups: [false, true, true] },
    { selected: true, title: '', groups: [true] },
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(body)), {
    confirmed: true,
    parts: [{ index: 1, title: 'Passage 2', group_indices: [1, 2] }, { index: 2 }],
  });
});

test('empty content only passes through on untouched full import', () => {
  const empty = { selected: false, title: '', groups: [null] };
  const part = { selected: true, title: '', groups: [null, true] };
  assert.deepEqual(confirmation([empty, part]), { confirmed: true });
  assert.deepEqual(confirmation([empty, { ...part, title: 'Section B' }]), {
    confirmed: true,
    parts: [{ index: 1, title: 'Section B', group_indices: [1] }],
  });
  assert.deepEqual(confirmation([empty, { ...part, selected: false }]).parts, []);
});
