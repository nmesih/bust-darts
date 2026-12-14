import test from 'node:test';
import assert from 'node:assert/strict';
import { errorText } from '../../js/ui/auth.js';

test('offline text is login specific only in the login form (M5)', () => {
  const e = { code: 'offline' };
  assert.match(errorText(e, 'login'), /giriş için bağlantı gerekiyor/);
  assert.equal(errorText(e, 'user'), 'İnternet bağlantısı yok, sonra tekrar dene');
  assert.equal(errorText(e, 'player'), 'İnternet bağlantısı yok, sonra tekrar dene');
  assert.equal(errorText({ code: 'taken' }, 'login'), 'Bu kullanıcı adı alınmış');
});
