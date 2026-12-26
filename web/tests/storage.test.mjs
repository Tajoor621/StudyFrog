import test from 'node:test';
import assert from 'node:assert/strict';
import {read, prepend, message, checkCapacity} from '../storage.mjs';

function fixture(n) {
  let data = JSON.stringify(Array.from({length:n}, (_, id) => ({id})));
  return { getItem: () => data, setItem: (_, value) => { data = value; } };
}
test('save twelfth and reject thirteenth', () => {
  const storage = fixture(11);
  prepend([{id:11}], storage);
  assert.equal(read(storage).length, 12);
  assert.throws(() => checkCapacity(1,storage), /Limit of 12/);
  assert.deepEqual(read(storage).at(-1), {id:10});
});
for (const [name,n,count] of [['duplicate',12,1],['import',11,2],['import',12,1],['save',13,1]]) {
  test(name+' into '+n+' leaves storage intact', () => {
    const storage = fixture(n), before = storage.getItem();
    assert.throws(() => prepend(Array(count).fill({id:1}),storage), /Limit of 12/);
    assert.equal(storage.getItem(), before);
  });
}
test('import ID collisions never overwrite', () => {
  const storage = fixture(1);
  prepend([{id:0}],storage);
  const [copy, original] = read(storage);
  assert.notEqual(copy.id, original.id);
  assert.equal(original.id,0);
});
test('quota and non-quota write errors have distinct messages', () => {
  for (const name of ['QuotaExceededError','SecurityError']) {
    const storage = fixture(1);
    storage.setItem = () => { throw new DOMException('',name); };
    assert.throws(() => prepend([{id:1}], storage), e =>
      message(e).includes('quota') === (name === 'QuotaExceededError'));
    assert.equal(read(storage).length,1);
  }
});
