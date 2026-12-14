export const EMOJIS = [
  '🎯', '🔥', '⚡', '🚀', '👑', '🦁', '🐯', '🦊', '🐺', '🦅',
  '🐻', '🐼', '🐸', '🐙', '🦄', '🐲', '🦈', '🐝', '🦉', '🐧',
  '😎', '🤠', '🥷', '🧙', '🤖', '👻', '👽', '💀', '🧠', '💪',
  '🍕', '🍔', '🌮', '🍩', '☕', '🍺', '⚽', '🏀', '🎸', '🎲',
];

export const COLORS = [
  '#e2392d', '#e9822b', '#d9b22c', '#1fa35b', '#17a2a2', '#4b8ff0', '#8b6cf0', '#d55fa8',
];

export function randomAvatar(rng = Math.random) {
  return {
    emoji: EMOJIS[Math.floor(rng() * EMOJIS.length)],
    color: COLORS[Math.floor(rng() * COLORS.length)],
  };
}

const SIZES = { sm: 28, md: 44, lg: 80 };

export function avatarHtml(player, size = 'sm') {
  const px = SIZES[size] || SIZES.sm;
  const emoji = player && EMOJIS.includes(player.emoji) ? player.emoji : '';
  const color = player && COLORS.includes(player.color) ? player.color : COLORS[0];
  return `<span class="avatar avatar-${SIZES[size] ? size : 'sm'}" aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;flex:none;width:${px}px;height:${px}px;border-radius:50%;background:${color};font-size:${Math.round(px * 0.55)}px;line-height:1">${emoji}</span>`;
}
