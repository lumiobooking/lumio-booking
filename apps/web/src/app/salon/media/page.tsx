'use client';
/**
 * rt647 — "GỬI ẢNH, VIDEO CHO LUMIO": the shop owner's own page.
 *
 * The library page is the team's and sits behind the AI office switch, so an owner had nowhere to send a picture but
 * a Google Drive folder. This is the one page an owner needs, made for a phone: on top what Lumio is waiting for this
 * week (each with its date and a button), then the trade's folders as large tiles with one line on what goes in, a
 * tile for "not sure" (the machine sorts those), and one big button. Nothing of the team's working pages is shown:
 * no plan, no reasons, no settings. Files go into the same library through /media-inbox (owner only, tenant from the
 * token), by the same sending code as the team's page (lib/bin-send).
 */
import { useCallback } from 'react';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { sendToBin } from '../../../lib/bin-send';
import { useVi } from '../../../components/office/OfficeKit';
import { MediaInbox, type MediaInboxView } from '../../../components/MediaInbox';

export default function SendMediaPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token } = useAuth();
  const { L } = useVi();
  const read = useCallback(() => apiFetch<MediaInboxView>('/media-inbox', { token, quiet: true }), [token]);
  const send = useCallback((f: File, o: { folder?: string; before: boolean; faceOk: boolean; onProgress?: (f: number) => void }) => sendToBin(f, { token, L, path: '/media-inbox/assets', ...o }), [token, L]);
  return <MediaInbox L={L} read={token ? read : null} send={send} />;
}
