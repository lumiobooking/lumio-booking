'use client';

/**
 * rt496 — Kho ảnh, video của tiệm, in the Marketing & AI menu. The same bin as
 * Tự động đăng bài, without the plan and the settings. Its route stays under
 * /salon/office so the AI office switch gates it the same way.
 */
import { AutopilotScreen } from '../../../../components/office/AutopilotScreen';

export default function LibraryPage() { return <AutopilotScreen binOnly />; }
