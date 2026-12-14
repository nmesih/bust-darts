import test from 'node:test';
import assert from 'node:assert/strict';
import { validUsername, usernameToEmail, validPlayerName, sameName } from '../../js/util.js';

test('usernameToEmail is case and Turkish insensitive', () => {
  assert.equal(usernameToEmail('İlker'), usernameToEmail('ilker'));
  assert.equal(usernameToEmail('Ali'), usernameToEmail('ALİ'));
  assert.equal(usernameToEmail('Ali'), usernameToEmail('Alı'));
  assert.equal(usernameToEmail('MESIH'), usernameToEmail('mesih'));
});

test('usernameToEmail is a valid email', () => {
  assert.match(usernameToEmail('test_ali'), /^u[0-9a-f]+@example\.com$/);
  assert.match(usernameToEmail('Çağrı'), /^u[0-9a-f]+@example\.com$/);
});

test('validUsername', () => {
  assert.equal(validUsername('test_ali'), true);
  assert.equal(validUsername('Çağrı.9'), true);
  assert.equal(validUsername('ab'), false);
  assert.equal(validUsername('a b'), false);
  assert.equal(validUsername('a'.repeat(20)), true);
  assert.equal(validUsername('a'.repeat(21)), false);
  assert.equal(validUsername('ali!'), false);
});

test('validPlayerName', () => {
  assert.equal(validPlayerName('Berk Y'), true);
  assert.equal(validPlayerName('   '), false);
  assert.equal(validPlayerName(''), false);
  assert.equal(validPlayerName('a'.repeat(20)), true);
  assert.equal(validPlayerName('a'.repeat(21)), false);
  assert.equal(validPlayerName('a\nb'), false);
});

test('sameName ignores spaces and case', () => {
  assert.equal(sameName('  Berk  Y ', 'berk y'), true);
  assert.equal(sameName('Ali', 'Veli'), false);
});

test('sameName folds dotless i with ASCII I', () => {
  assert.equal(sameName('MESIH', 'mesih'), true);
  assert.equal(sameName('ISIL', 'ısıl'), true);
  assert.equal(sameName('ALI', 'Alı'), true);
  assert.equal(sameName('ALİ', 'ali'), true);
  assert.equal(sameName('Ali', 'Veli'), false);
});
