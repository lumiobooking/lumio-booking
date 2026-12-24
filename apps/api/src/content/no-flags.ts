/**
 * rt601 — NO NATIONAL FLAGS, EVER (the CEO's rule, 24/12/2026).
 *
 * Nothing Lumio writes or designs for a shop carries a country's flag: not a
 * caption, not the words on a picture, not a reel's subtitle. A flag on a
 * small business's post reads as a political or national statement the shop
 * never made, and its customers are of every origin.
 *
 * In text a flag is an emoji: a pair of "regional indicator" letters (🇻🇳 is
 * V + N), one of the tagged black-flag sequences (England, Scotland, Wales),
 * or the crossed flags of Japan. This takes them out and tidies the space
 * they leave. It is applied where every post's text is saved and again where
 * it is sent, so no path — the AI's, the team's, an old row — gets one through.
 * Pure.
 */
const FLAG = /[\u{1F1E6}-\u{1F1FF}]+|\u{1F3F4}[\u{E0020}-\u{E007F}]+|\u{1F38C}\uFE0F?/gu;

/** Does the text carry a national flag? Pure. */
export function hasFlag(text: unknown): boolean {
  FLAG.lastIndex = 0;
  return FLAG.test(String(text ?? ''));
}

/** The text with every national flag removed. Pure. */
export function stripFlags(text: unknown): string {
  return String(text ?? '').replace(FLAG, '').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+(\r?\n)/g, '$1').replace(/^[ \t]+$/gm, '').replace(/ +([.,!?;:])/g, '$1');
}
