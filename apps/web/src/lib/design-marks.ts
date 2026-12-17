'use client';

/**
 * rt469 — which appointments have a design photo, for the small 📷 on the
 * calendar. One shared set: the page that loads appointments loads the marks
 * for the same window, and every block reads it through useDesignMark().
 */
import { useSyncExternalStore } from 'react';
import { apiFetch } from './api';

export interface DesignMark { appointmentId: string; photos: number; level: string | null; seen: boolean }

let marks = new Map<string, DesignMark>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export async function loadDesignMarks(token: string | null | undefined, from: string, to: string): Promise<void> {
  if (!token) return;
  try {
    const rows = await apiFetch<DesignMark[]>(`/appointment-designs?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { token });
    marks = new Map((rows ?? []).map((r) => [r.appointmentId, r]));
    emit();
  } catch { /* the 📷 is a hint; the calendar works without it */ }
}

/** After "Đã xem" — the mark turns quiet without a reload. */
export function markDesignSeen(id: string): void {
  const m = marks.get(id);
  if (!m || m.seen) return;
  marks = new Map(marks).set(id, { ...m, seen: true });
  emit();
}

export function useDesignMark(id: string | null | undefined): DesignMark | null {
  return useSyncExternalStore(
    (f) => { subs.add(f); return () => { subs.delete(f); }; },
    () => (id ? marks.get(id) ?? null : null),
    () => null,
  );
}
