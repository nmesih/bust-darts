import test from 'node:test';
import assert from 'node:assert/strict';
import { statusTexts } from '../../js/status.js';

const base = { online: true, pending: 0, refreshOk: true, fetchedAt: null, now: Date.parse('2026-12-14T12:00:00Z') };
test('status texts', () => {
  assert.deepEqual(statusTexts(base), []);
  assert.deepEqual(statusTexts({ ...base, online: false }), ['Çevrimdışı']);
  assert.deepEqual(statusTexts({ ...base, pending: 2 }), ['2 maç gönderilmeyi bekliyor']);
  assert.deepEqual(statusTexts({ ...base, failed: 1 }), ['1 maç gönderilemedi']);
  assert.equal(statusTexts({ ...base, refreshOk: false, fetchedAt: '2026-12-14T11:55:00Z' }).length, 0);
  assert.match(statusTexts({ ...base, refreshOk: false, fetchedAt: '2026-12-14T11:00:00Z' })[0], /^Son güncelleme: \d\d:\d\d, güncel değil$/);
  assert.equal(statusTexts({ ...base, refreshOk: false })[0], 'Veriler henüz indirilmedi');
});
