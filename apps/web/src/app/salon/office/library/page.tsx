'use client';

/**
 * rt496 — Kho ảnh, video của tiệm, in the Marketing & AI menu. The same bin as
 * Tự động đăng bài, without the plan and the settings. Its route stays under
 * /salon/office so the AI office switch gates it the same way.
 *
 * rt530: "Kho & dựng" — the two screens that make posts out of this stock
 * (designing pictures, the AI video) are one tap away from here.
 */
import { AutopilotScreen } from '../../../../components/office/AutopilotScreen';

// rt649: the two links ("Thiết kế ảnh", "Dựng video AI") moved into the page's own third card — fixed over the corner
// they covered the "ask the shop" column of the new layout.
export default function LibraryPage() {
  return <AutopilotScreen binOnly />;
}
