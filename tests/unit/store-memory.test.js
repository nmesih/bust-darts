import test from 'node:test';
import assert from 'node:assert/strict';
import runStoreContract from '../contract/store.contract.js';
import { createMemoryStore, StoreError } from '../../js/store-memory.js';

const fakeStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
};
const sess = () => 'bust.mem.session.' + crypto.randomUUID();

runStoreContract(test, {
  newBackend: fakeStorage,
  client: b => createMemoryStore({ storage: b, sessionKey: sess() }),
  clientAt: (b, now) => createMemoryStore({ storage: b, sessionKey: sess(), now }),
  inviteCode: 'DENEME',
  prefix: 'test_',
  skipTime: false,
  adminLogin: async c => { await c.signUp('test_admin', 'sifre123', 'DENEME'); },
});

test('memory: first user is admin, later ones are not', async () => {
  const s = fakeStorage();
  const a = createMemoryStore({ storage: s, sessionKey: 'a' }), b = createMemoryStore({ storage: s, sessionKey: 'b' });
  assert.equal((await a.signUp('test_ilk', 'sifre123', 'DENEME')).isAdmin, true);
  assert.equal((await b.signUp('test_ikinci', 'sifre123', 'DENEME')).isAdmin, false);
});

test('memory: shared data lives under bust.mem, StoreError carries code', async () => {
  const s = fakeStorage();
  const a = createMemoryStore({ storage: s });
  await a.signUp('test_ilk', 'sifre123', 'DENEME');
  const d = JSON.parse(s.getItem('bust.mem'));
  assert.equal(d.users.length, 1);
  await assert.rejects(a.signUp('test_ilk', 'sifre123', 'DENEME'), e => e instanceof StoreError && e.code === 'taken');
});
