import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveProduct } from '../src/admin/services/archiveProduct.js';
import { checkCartAvailability } from '../netlify/functions/utils/cartAvailability.mjs';

function mockArchive(result) {
  const calls = [];
  const query = {
    from(table) { calls.push(['from', table]); return this; },
    update(fields) { calls.push(['update', fields]); return this; },
    eq(...args) { calls.push(['eq', ...args]); return this; },
    is(...args) { calls.push(['is', ...args]); return this; },
    select(...args) { calls.push(['select', ...args]); return this; },
    async maybeSingle() { return result; }
  };
  return { query, calls };
}

test('archive updates the parent only; retains variants/images/history', async () => {
  const row = { id: 54, active: false, archived_at: '2026-12-12T02:00:00Z' };
  const { query, calls } = mockArchive({ data: row, error: null });
  assert.equal(await archiveProduct(query, 54), row);
  assert.deepEqual(calls.map(x => x[0]), ['from', 'update', 'eq', 'is', 'select']);
  assert.equal(calls[0][1], 'products');
  assert.equal(calls[1][1].active, false);
  assert.ok(Date.parse(calls[1][1].archived_at));
  assert.deepEqual(calls[2], ['eq', 'id', 54]);
  assert.deepEqual(calls[3], ['is', 'archived_at', null]);
});

test('archive rejects database failure and zero affected rows', async () => {
  const error = new Error('permission denied');
  await assert.rejects(archiveProduct(mockArchive({ error }).query, 54), /permission denied/);
  await assert.rejects(archiveProduct(mockArchive({ data: null, error: null }).query, 54), /No se pudo confirmar/);
});

function mockCart(data, error) {
  const calls = [];
  return { calls, db: {
    from(table) { calls.push(['from', table]); return this; },
    select(fields) { calls.push(['select', fields]); return this; },
    in(...args) { calls.push(['in', ...args]); return this; },
    async eq(...args) { calls.push(['eq', ...args]); return { data, error }; },
  }};
}

test('checkout accepts active matching variants only and deduplicates lookups', async () => {
  const { db, calls } = mockCart([{ id: 1, product_id: 2 }]);
  assert.equal(await checkCartAvailability(db,[{id:1,product_id:2},{id:'1',product_id:'2'}]), true);
  assert.deepEqual(calls[2], ['in','id',[1]]);
  assert.deepEqual(calls[3], ['eq','products.active',true]);
  assert.equal(await checkCartAvailability(db,[{id:1,product_id:54}]), false);
});

test('checkout rejects deleted/archived products and fails closed on DB errors', async () => {
  assert.equal(await checkCartAvailability(mockCart([]).db,[{id:188,product_id:54}]), false);
  await assert.rejects(checkCartAvailability(mockCart(null, new Error('DB unavailable')).db,[{id:188,product_id:54}]), /DB unavailable/);
});
