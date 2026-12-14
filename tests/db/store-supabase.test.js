// Ortak Store sozlesmesi, canli Supabase'e karsi. Yalniz test_ onekli veri olusturur.
// Calistirma: set -a; . <test.env>; set +a; node --test tests/db/
import test from 'node:test';
import runStoreContract from '../contract/store.contract.js';
import { INVITE, ADMIN_USER, ADMIN_PASS, prefix, newClient } from './live.js';

if (!INVITE) {
  test('live contract needs BUST_TEST_INVITE', { skip: 'BUST_TEST_INVITE is not set' }, () => {});
} else {
  runStoreContract(test, {
    newBackend: () => ({}),
    client: () => newClient(),
    inviteCode: INVITE,
    prefix,
    skipTime: true,      // claim TTL sunucu saatini kullanir
    adminLogin: ADMIN_USER && ADMIN_PASS ? async c => { await c.signIn(ADMIN_USER, ADMIN_PASS); } : null,
  });
}
