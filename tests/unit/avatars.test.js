import test from 'node:test';
import assert from 'node:assert/strict';
import { EMOJIS, COLORS, randomAvatar, avatarHtml } from '../../js/avatars.js';

test('lists have expected sizes and no duplicates', () => {
  assert.ok(EMOJIS.length >= 36 && EMOJIS.length <= 48);
  assert.equal(new Set(EMOJIS).size, EMOJIS.length);
  assert.equal(COLORS.length, 8);
  for (const c of COLORS) assert.match(c, /^#[0-9a-f]{6}$/i);
});

test('randomAvatar returns members of lists', () => {
  for (let i = 0; i < 50; i++) {
    const a = randomAvatar();
    assert.ok(EMOJIS.includes(a.emoji));
    assert.ok(COLORS.includes(a.color));
  }
  assert.deepEqual(randomAvatar(() => 0), { emoji: EMOJIS[0], color: COLORS[0] });
  assert.deepEqual(randomAvatar(() => 0.999999), { emoji: EMOJIS.at(-1), color: COLORS.at(-1) });
});

test('avatarHtml renders emoji in colored aria-hidden circle', () => {
  const h = avatarHtml({ emoji: EMOJIS[3], color: COLORS[2] }, 'md');
  assert.ok(h.includes(EMOJIS[3]));
  assert.ok(h.includes(COLORS[2]));
  assert.ok(h.includes('aria-hidden="true"'));
});

test('avatarHtml escapes nothing unsafe: unknown values give empty circle', () => {
  const h = avatarHtml({ emoji: '<script>alert(1)</script>', color: '"><img src=x onerror=1>' }, 'lg');
  assert.ok(!h.includes('<script'));
  assert.ok(!h.includes('<img'));
  assert.ok(!h.includes('alert'));
  assert.ok(h.includes(COLORS[0]));
  assert.ok(h.includes('aria-hidden="true"'));
});

test('avatarHtml defaults size to sm', () => {
  assert.equal(avatarHtml({ emoji: EMOJIS[0], color: COLORS[0] }), avatarHtml({ emoji: EMOJIS[0], color: COLORS[0] }, 'sm'));
});
