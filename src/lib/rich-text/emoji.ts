/**
 * The emojis offered by the description editor. Each one is a single Unicode
 * emoji (optionally followed by the emoji variation selector U+FE0F), so it is
 * stored as plain text and works in search, Excel and messenger posts.
 *
 * public/fonts/clicksp-emoji.woff2 holds exactly these emojis (Twemoji,
 * subset by scripts/emoji-font/subset.sh), so every visitor sees the same
 * colour picture, also on old phones without them. Change this list and the
 * font together: tests check they match.
 */
export const DESCRIPTION_EMOJIS = [
  // Signs and checks
  "✅", "✔️", "❌", "⚠️", "❗", "❓", "ℹ️", "📌", "📍", "💡", "🔔", "🆕", "🔝", "🎯", "💯",
  // Stars and highlights
  "⭐", "🌟", "✨", "🔥", "⚡", "💥", "🏆", "🥇", "🎁", "🎉",
  // Motorcycle and parts
  "🏍️", "🛵", "🛞", "⛽", "🔋", "🛢️", "⚙️", "🔧", "🔩", "🛠️", "🧰", "🪛", "🔦", "📏", "🧪", "🧴", "⛑️", "🏁", "🚦", "🛣️", "🔑",
  // Shop and delivery
  "🚚", "📦", "🏷️", "💰", "💵", "💳", "🛒", "🏪", "📞", "📱", "💬", "📝", "📋", "📅", "⏰", "⏱️", "🔒", "🛡️",
  // Colours
  "🔴", "🟠", "🟡", "🟢", "🔵", "🟣", "⚫", "⚪", "🟤",
  // Hands and faces
  "👍", "👌", "👏", "🙏", "🤝", "💪", "👉", "👈", "☝️", "👀", "😊", "🙂", "😍", "😎", "🤩", "😉",
  // Hearts
  "❤️", "🧡", "💛", "💚", "💙", "🖤",
  // Weather
  "☀️", "🌧️", "❄️", "💧", "🌈",
] as const;

/** Every code point the emoji font covers (variation selector included). */
export function emojiCodePoints(): number[] {
  const set = new Set<number>([0xfe0f]);
  for (const e of DESCRIPTION_EMOJIS) for (const ch of e) set.add(ch.codePointAt(0)!);
  return [...set].sort((a, b) => a - b);
}
