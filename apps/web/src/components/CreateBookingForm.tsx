'use client';

// ---------------------------------------------------------------------------
// The "new booking" form — one booker, optionally a party, each person with
// their own services and technician. Used on the bookings page (inline) and
// as a pop-up from the calendar ("Đặt lịch"), so a booking is made without
// leaving the day being looked at.
// ---------------------------------------------------------------------------

import { askContactText, askForContact, phoneModeOf, skipContactText } from '../lib/desk-contact';
import { useEffect, useState, FormEvent } from 'react';
import { apiFetch } from '../lib/api';
import { wallToInstantISO } from '../lib/datetime';
import { ui } from '../lib/ui';
import { useLang, tr } from '../lib/i18n';
import { NoShowWarning } from './NoShowWarning';
import { RecordAlertByPhone } from './RecordAlert';
import { deskHoursCheck, hoursBlocks, hoursMessage, wallLabel, type HoursRules } from '../lib/desk-hours';
import { ind, uiIndustry } from '../lib/ui-industry';
import { SlotPicker } from './SlotPicker';
import { hasHours } from '../lib/slot-picker';
import { CustomerPicker, type CustomerHistoryView, type CustomerLookupRow, type PickedCustomer } from './CustomerPicker';
import { ServicePicker } from './ServicePicker';
import { formatPrice } from '../lib/money';

export interface BookingFormService {
  id: string; name: string; durationMinutes: number;
  /** Price and menu group, when the caller has them: the picker shows a quote and group tabs. */
  priceCents?: number; isActive?: boolean; walkInOnly?: boolean; category?: { id: string; name: string } | null;
}
export interface BookingFormStaff { id: string; firstName: string; lastName: string | null; isActive: boolean }
/** What the form reads of existing bookings: who is busy when. */
export interface BookingFormBooking { status: string; startTime: string; endTime: string; assignedStaff: { id: string } | null }
type Service = BookingFormService;
type Staff = BookingFormStaff;
type Booking = BookingFormBooking;

export function CreateBookingForm({
  token,
  services,
  staff,
  bookings,
  initial,
  salonTz,
  hours,
  isOwner,
  onCreated,
  bare,
  onCancel,
  currency,
}: {
  token: string;
  services: Service[];
  staff: Staff[];
  bookings: Booking[];
  initial?: { staffId?: string; startLocal?: string; firstName?: string; lastName?: string; phone?: string };
  /** The salon's timezone: the picker is the SALON's wall clock, whoever is typing. */
  salonTz?: string;
  hours?: HoursRules | null;
  isOwner?: boolean;
  onCreated: () => void;
  /** Inside a pop-up: no card frame, header and footer stay in view while the form scrolls. */
  bare?: boolean;
  /** Shows a close button in the header. */
  onCancel?: () => void;
  /** For the price on each service card and the total. */
  currency?: string;
}) {
  const { lang } = useLang();
  const t = (k: string) => tr(k, lang);
  const vi = lang === 'vi';
  // The owner pressed "book outside hours anyway" for THIS time.
  const [overrideAt, setOverrideAt] = useState<string | null>(null);
  // One row per person in the party; index 0 is the booker. Friends coming
  // together rarely want the same thing — one takes gel, one takes a pedicure —
  // so each person carries their own service list and their own name.
  // Each person also carries their own technician: two friends booked for
  // the same hour are two chairs, and the salon often knows who takes whom
  // ("Lan does the gel, Mai's pedicure goes to Tú"). '' = pick by turn and
  // skill, '__none' = leave for later, else a staff id. The booker's lives in
  // form.staffId (the field above), the guests' here.
  const [people, setPeople] = useState<{ name: string; serviceIds: string[]; staffId: string }[]>([{ name: '', serviceIds: [], staffId: '' }]);
  const [who, setWho] = useState(0); // whose services the picker below is editing
  const serviceIds = people[who]?.serviceIds ?? [];
  const setServiceIds = (fn: (ids: string[]) => string[]) =>
    setPeople((ps) => ps.map((p, i) => (i === who ? { ...p, serviceIds: fn(p.serviceIds) } : p)));
  // The customer on file this booking is for (null = new), and what the
  // records say about her — the "same as last time" bar and her usual tech.
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [hist, setHist] = useState<CustomerHistoryView | null>(null);
  const [form, setForm] = useState({
    startLocal: initial?.startLocal ?? '',
    staffId: initial?.staffId ?? '',
    partySize: '1',
    customerFirstName: initial?.firstName ?? '',
    customerLastName: initial?.lastName ?? '',
    customerBirthDate: '',
    customerEmail: '',
    customerPhone: initial?.phone ?? '',
    // Real estate: the property to view; home services: the client's address.
    location: '',
  });
  const askLocation = uiIndustry() === 'REAL_ESTATE' || uiIndustry() === 'SERVICE';
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // rt521: a party whose lead is booked but some guests are not yet. The form
  // stays open on them (it used to close and take the "1/2 booked" note with
  // it), says why each one was refused, and retries only those guests.
  const [party, setParty] = useState<{ groupId: string; startTime: string; groupNote: string; outsideOk: boolean; here: boolean; lead: string; failed: number[] } | null>(null);
  // "The customer is here now" — null = follow the time (on for a start near
  // now), true/false = the desk decided. A walk-in booked at the counter must
  // land as "Đã đến" (ARRIVED) and on the floor, not as Pending.
  const [hereChoice, setHereChoice] = useState<boolean | null>(null);

  function up(key: keyof typeof form, v: string) {
    setForm((f) => ({ ...f, [key]: v }));
  }
  const toggleSvc = (id: string) =>
    setServiceIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const totalMinutes = serviceIds.reduce((sum, id) => sum + (services.find((s) => s.id === id)?.durationMinutes ?? 0), 0);
  const hasPrices = services.some((s) => typeof s.priceCents === 'number');
  const totalCents = people.reduce((sum, p) => sum + p.serviceIds.reduce((n, id) => n + (services.find((s) => s.id === id)?.priceCents ?? 0), 0), 0);
  const custValue: PickedCustomer = { id: customerId, firstName: form.customerFirstName, lastName: form.customerLastName, phone: form.customerPhone, email: form.customerEmail, birthDate: form.customerBirthDate };
  /** The picker chose someone (or started a new one): fill the fields, remember her history, suggest her usual tech and her last services. */
  const onCustomer = (v: PickedCustomer, row: CustomerLookupRow | null) => {
    setCustomerId(v.id);
    setForm((f) => ({ ...f, customerFirstName: v.firstName, customerLastName: v.lastName, customerPhone: v.phone, customerEmail: v.email, customerBirthDate: v.birthDate }));
    const h = row?.history ?? null;
    setHist(h);
    if (!row) return;
    const fav = h?.favoriteStaff && staff.find((s) => s.id === h.favoriteStaff!.id && s.isActive) ? h.favoriteStaff.id : null;
    if (fav && !form.staffId) up('staffId', fav);
    // Her last services, when nothing is picked yet — one tap undoes it.
    const lastIds = (h?.last?.services ?? []).map((x) => x.id).filter((id) => services.some((s) => s.id === id && s.isActive !== false));
    if (lastIds.length && people[0].serviceIds.length === 0) setPeople((ps) => ps.map((p, i) => (i === 0 ? { ...p, serviceIds: lastIds } : p)));
  };
  // Expected finish time, so staff can see the slot the booking will occupy.
  const endsAt = (() => {
    if (!form.startLocal || totalMinutes <= 0) return '';
    const d = new Date(form.startLocal);
    if (Number.isNaN(d.getTime())) return '';
    d.setMinutes(d.getMinutes() + totalMinutes);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  })();
  const partyN = Math.max(1, Math.min(10, parseInt(form.partySize, 10) || 1));
  // The party holds its chairs until the slowest member is done.
  const longestMin = Math.max(0, ...people.map((p) => p.serviceIds.reduce((sum, id) => sum + (services.find((s) => s.id === id)?.durationMinutes ?? 0), 0)));

  // Grow or shrink the party to match the People box. A new guest starts with
  // the booker's services because that is the common case on a phone call;
  // staff then change only the one who wants something else.
  useEffect(() => {
    setPeople((ps) => {
      if (ps.length === partyN) return ps;
      if (ps.length > partyN) return ps.slice(0, partyN);
      const seed = ps[0]?.serviceIds ?? [];
      return [...ps, ...Array.from({ length: partyN - ps.length }, () => ({ name: '', serviceIds: [...seed], staffId: '' }))];
    });
    setWho((i) => Math.min(i, partyN - 1));
  }, [partyN]);

  // How many technicians are actually free for this slot. A group of four
  // arriving to a shop with two free chairs is the failure that costs a salon
  // the whole table, so the number is put in front of staff BEFORE they
  // promise the time — as a warning, never as a block: the owner is allowed to
  // squeeze a group in and rearrange.
  const freeStaff = (() => {
    // The party holds its chairs until the SLOWEST member is done, so the
    // window to test is the longest service list in the group, not the one
    // whose tab happens to be open.
    const longest = Math.max(
      0,
      ...people.map((p) => p.serviceIds.reduce((sum, id) => sum + (services.find((s) => s.id === id)?.durationMinutes ?? 0), 0)),
    );
    if (!form.startLocal || longest <= 0) return null;
    const start = new Date(wallToInstantISO(form.startLocal, salonTz || undefined));
    if (Number.isNaN(start.getTime())) return null;
    const end = new Date(start.getTime() + longest * 60_000);
    const DEAD = new Set(['CANCELLED', 'COMPLETED', 'NO_SHOW']);
    const busy = new Set(
      bookings
        .filter((b) => !DEAD.has(b.status) && b.assignedStaff?.id)
        .filter((b) => new Date(b.startTime) < end && new Date(b.endTime) > start)
        .map((b) => b.assignedStaff!.id),
    );
    const active = staff.filter((s) => s.isActive);
    return { free: active.filter((s) => !busy.has(s.id)).length, total: active.length, busy };
  })();
  // The technician each person is down for, in one list (index 0 = booker).
  const staffOf = (i: number) => (i === 0 ? form.staffId : people[i]?.staffId ?? '');
  const setStaffOf = (i: number, v: string) => {
    if (i === 0) up('staffId', v);
    else setPeople((ps) => ps.map((p, j) => (j === i ? { ...p, staffId: v } : p)));
  };
  const nameOf = (i: number) => (i === 0
    ? (form.customerFirstName.trim() || t('bk.you'))
    : (people[i]?.name?.trim() || `${t('bk.guestLabel')} ${i + 1}`));
  const staffName = (id: string) => { const s = staff.find((x) => x.id === id); return s ? `${s.firstName}${s.lastName ? ` ${s.lastName}` : ''}` : ''; };
  // One technician named for two people at the same hour: they cannot do both
  // at once. A warning, not a block — some salons run one tech on two
  // pedicure chairs, and the owner knows.
  const doubleBooked = (() => {
    const seen = new Map<string, number[]>();
    for (let i = 0; i < partyN; i++) {
      const id = staffOf(i);
      if (!id || id === '__none') continue;
      seen.set(id, [...(seen.get(id) ?? []), i]);
    }
    return [...seen.entries()].filter(([, idx]) => idx.length > 1).map(([id, idx]) => ({ name: staffName(id), who: idx.map(nameOf) }));
  })();
  const staffSelect = (i: number) => (
    <select style={ui.input} value={staffOf(i)} onChange={(e) => setStaffOf(i, e.target.value)}>
      <option value="">{ind(vi ? '⚡ Tự chọn thợ (theo lượt, đúng tay nghề)' : '⚡ Pick automatically (turns + skills)')}</option>
      <option value="__none">{t('bk.leaveUnassigned')}</option>
      {staff.filter((s) => s.isActive || s.id === staffOf(i)).map((s) => {
        const busyThen = freeStaff?.busy.has(s.id);
        const takenBy = Array.from({ length: partyN }, (_, j) => j).filter((j) => j !== i && staffOf(j) === s.id).map(nameOf);
        return (
          <option key={s.id} value={s.id}>
            {s.firstName} {s.lastName ?? ''}{hist?.favoriteStaff?.id === s.id ? (vi ? ' ★ thợ quen' : ' ★ her usual') : ''}{busyThen ? (vi ? ' · đang có lịch giờ này' : ' · booked then') : ''}{takenBy.length ? (vi ? ` · đã giao cho ${takenBy.join(', ')}` : ` · given to ${takenBy.join(', ')}`) : ''}
          </option>
        );
      })}
    </select>
  );
  const staffShort = freeStaff !== null && partyN > freeStaff.free;
  // Opening hours, checked the moment a time is picked (the server checks too).
  const hoursCheck = form.startLocal ? deskHoursCheck(form.startLocal, hours, vi) : ({ ok: true } as const);
  // Before opening / after closing: a reminder, the desk may still book.
  // A closed day or a day off: refused unless the owner overrides.
  const offHours = !hoursCheck.ok && !hoursBlocks(hoursCheck);
  const outside = hoursBlocks(hoursCheck) && overrideAt !== form.startLocal;
  // Minutes since the chosen time, on the salon's clock. The desk may record a
  // customer already in the chair (up to 12 hours back — the server agrees);
  // older than that is a wrong day or an AM/PM slip.
  const pastMin = (() => {
    if (!form.startLocal) return 0;
    const at = Date.parse(wallToInstantISO(form.startLocal, salonTz || undefined));
    return Number.isFinite(at) ? Math.floor((Date.now() - at) / 60_000) : 0;
  })();
  const tooOld = pastMin > 12 * 60;
  // Same window as the server (bookings.service arrivedNowApplies): up to 30
  // min ahead, up to 12 h back. Ticked by itself for a start between 10 min
  // ahead and 2 h ago — the receptionist booking the person at the counter.
  const hereAllowed = !!form.startLocal && pastMin >= -30 && !tooOld;
  const hereAuto = hereAllowed && pastMin >= -10 && pastMin <= 120;
  const hereNow = hereAllowed && (hereChoice ?? hereAuto);
  const pastText = tooOld
    ? (vi ? 'Giờ này đã qua hơn 12 tiếng — kiểm tra lại ngày và sáng/chiều (AM/PM).' : 'That time is more than 12 hours ago — check the date and AM/PM.')
    : (vi ? `Giờ này đã qua ${pastMin < 60 ? `${pastMin} phút` : `${Math.floor(pastMin / 60)} giờ ${pastMin % 60} phút`} — vẫn ghi được (khách đã đến / ghi bù).`
      : `That time was ${pastMin < 60 ? `${pastMin} min` : `${Math.floor(pastMin / 60)} h ${pastMin % 60} min`} ago — it can still be recorded (customer already here).`);
  // '' = let the system pick by turn; '__none' = leave it for later on purpose.
  const autoPick = form.staffId !== '__none';
  const chosenStaff = form.staffId && form.staffId !== '__none' ? form.staffId : '';

  // One guest of a party: same time and group as the lead, no contact of their own.
  async function postGuest(i: number, ctx: { groupId: string; startTime: string; groupNote: string; outsideOk: boolean; here: boolean; lead: string }): Promise<string | null> {
    const g = people[i];
    try {
      await apiFetch('/bookings', {
        method: 'POST',
        token,
        body: {
          serviceId: g.serviceIds[0],
          serviceIds: g.serviceIds,
          startTime: ctx.startTime,
          customerFirstName: g.name.trim() || `${t('bk.guestLabel')} ${i + 1}`,
          // This guest's own technician; '' = by turn and skill.
          ...(g.staffId && g.staffId !== '__none' ? { staffId: g.staffId } : { autoAssign: g.staffId !== '__none' }),
          ...(ctx.outsideOk ? { outsideHours: true } : {}),
          partySize: partyN,
          groupId: ctx.groupId,
          notes: `${ctx.groupNote} — ${ctx.lead}`.trim(),
          ...(ctx.here ? { arrivedNow: true } : {}),
        },
      });
      return null;
    } catch (err) {
      return (err instanceof Error ? err.message : String(err)).replace(/^[A-Z_]{4,}:\s*/, '');
    }
  }

  // Guests that were refused: name and the server's reason, one per line.
  function partialMessage(failed: { i: number; why: string }[]) {
    const who = (i: number) => people[i]?.name.trim() || `${t('bk.guestLabel')} ${i + 1}`;
    const head = vi
      ? `Đã đặt ${partyN - failed.length}/${partyN} người. Chưa đặt được:`
      : `Booked ${partyN - failed.length} of ${partyN}. Not booked yet:`;
    const tail = vi ? 'Đổi thợ hoặc dịch vụ cho người này ở trên, rồi bấm “Thêm khách còn thiếu”.' : 'Change their technician or service above, then press “Add the missing guests”.';
    return `${head} ${failed.map((f) => `${who(f.i)} — ${f.why}`).join(' · ')}. ${tail}`;
  }

  async function retryGuests() {
    if (!party) return;
    setError(null); setSubmitting(true);
    const failed: { i: number; why: string }[] = [];
    for (const i of party.failed) {
      const why = await postGuest(i, party);
      if (why) failed.push({ i, why });
    }
    setSubmitting(false);
    if (failed.length) { setParty({ ...party, failed: failed.map((f) => f.i) }); setError(partialMessage(failed)); return; }
    setParty(null);
    onCreated();
  }

  // rt750: one question before a booking nobody can call is saved
  const [noPhone, setNoPhone] = useState<'ask' | 'ok' | null>(null);
  useEffect(() => { setNoPhone(null); }, [customerId, form.customerFirstName, form.customerPhone, form.customerEmail]);

  async function submit(e: FormEvent | null, anyway = false) {
    e?.preventDefault();
    if (party) { void retryGuests(); return; }
    setError(null);
    if (serviceIds.length === 0) { setError(t('bk.pickAtLeastOne')); return; }
    if (!form.customerFirstName.trim() && !customerId) { setError(vi ? 'Chọn khách cũ hoặc nhập tên khách mới.' : 'Pick a customer or type a new name.'); return; }
    if (!customerId && phoneModeOf(hours) === 'require' && form.customerPhone.replace(/\D/g, '').length < 8) { setError(vi ? 'Tiệm đã đặt: khách mới cần số điện thoại.' : 'This salon requires a phone number for a new client.'); return; }
    if (!form.startLocal) { setError(vi ? 'Chọn giờ hẹn.' : 'Pick a time.'); return; }
    // A guest with no service would silently be booked on the booker's, which
    // is how a pedicure turns into a gel set at the till.
    const empty = people
      .map((p, i) => ({ i, p }))
      .filter(({ p }) => p.serviceIds.length === 0)
      .map(({ p, i }) => (i === 0 ? (form.customerFirstName.trim() || t('bk.you')) : (p.name.trim() || `${t('bk.guestLabel')} ${i + 1}`)));
    if (empty.length > 0) { setError(t('bk.missingSvc').replace('{who}', empty.join(', '))); return; }
    if (outside) { setError(hoursMessage(form.startLocal, hoursCheck, vi)); return; }
    if (tooOld) { setError(pastText); return; }
    // rt521: the server refuses one technician on two people at the same hour,
    // and a technician already booked then — say so BEFORE the lead is booked,
    // not after, with half the party on the calendar.
    if (doubleBooked.length) {
      const d = doubleBooked[0];
      setError(vi ? `${d.name} không làm cùng lúc cho ${d.who.join(' và ')} được — chọn thợ khác cho một người (hoặc để “Tự chọn thợ”).`
        : `${d.name} cannot serve ${d.who.join(' and ')} at the same time — pick another technician for one of them (or “Pick automatically”).`);
      return;
    }
    const busyGuest = people.map((p, i) => ({ p, i })).find(({ p, i }) => i > 0 && i < partyN && p.staffId && p.staffId !== '__none' && freeStaff?.busy.has(p.staffId));
    if (busyGuest) {
      setError(vi ? `${staffName(busyGuest.p.staffId)} đã có lịch giờ này — chọn thợ khác cho ${nameOf(busyGuest.i)} (hoặc để “Tự chọn thợ”).`
        : `${staffName(busyGuest.p.staffId)} is booked at that time — pick another technician for ${nameOf(busyGuest.i)} (or “Pick automatically”).`);
      return;
    }
    if (askForContact({ mode: phoneModeOf(hours), phone: form.customerPhone, email: form.customerEmail, hereNow, answered: anyway || noPhone === 'ok' })) { setNoPhone('ask'); return; }
    if (anyway) setNoPhone('ok');
    setSubmitting(true);
    // form.startLocal is the SALON's wall clock — the receptionist typed the
    // customer's hour, not their own browser's. The salon's zone is passed in
    // explicitly: the stored one in the browser can be missing or another salon's.
    const startTime = wallToInstantISO(form.startLocal, salonTz || undefined);
    const outsideOk = hoursBlocks(hoursCheck) && overrideAt === form.startLocal;
    const groupNote = partyN > 1 ? `${t('bk.groupNote')} (${partyN})` : undefined;
    // One id shared by the whole party. The note is for humans; this is what
    // the calendar and the till read.
    const groupId = partyN > 1
      ? (globalThis.crypto?.randomUUID?.() ?? `grp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)
      : undefined;
    try {
      await apiFetch('/bookings', {
        method: 'POST',
        token,
        body: {
          // First pick = primary service; the rest ride along as service lines
          // (same visit, durations added up server-side).
          serviceId: people[0].serviceIds[0],
          serviceIds: people[0].serviceIds,
          // datetime-local is local time; convert to a UTC ISO string.
          startTime,
          staffId: chosenStaff || undefined,
          // No technician picked: the system chooses one by turn and skill.
          autoAssign: chosenStaff ? undefined : autoPick,
          ...(outsideOk ? { outsideHours: true } : {}),
          // A customer picked from the records books onto her own card.
          customerId: customerId ?? undefined,
          customerFirstName: form.customerFirstName,
          customerLastName: form.customerLastName || undefined,
          // Birthday is opt-in and only used for birthday campaigns.
          customerBirthDate: form.customerBirthDate || undefined,
          customerEmail: form.customerEmail || undefined,
          customerPhone: form.customerPhone || undefined,
          partySize: partyN,
          groupId,
          notes: groupNote,
          ...(hereNow ? { arrivedNow: true } : {}),
          location: askLocation ? form.location.trim() || undefined : undefined,
        },
      });

      // Everyone else in the party: same time, same services, no contact
      // details. Their names are unknown on a phone call and their numbers are
      // not the booker's, so sending the booker's phone again would merge four
      // strangers into one customer record. Staff rename them on arrival.
      // Each guest goes to the technician picked for them; a guest left on
      // "automatic" is placed by turn rotation and skill, like before.
      if (partyN > 1 && groupId) {
        const ctx = { groupId, startTime, groupNote: groupNote ?? '', outsideOk, here: hereNow, lead: form.customerFirstName || '' };
        const failed: { i: number; why: string }[] = [];
        for (let i = 1; i < partyN; i++) {
          const why = await postGuest(i, ctx);
          if (why) failed.push({ i, why });
        }
        if (failed.length) {
          // The lead IS booked: keep the form open on the guests still missing.
          setParty({ ...ctx, failed: failed.map((f) => f.i) });
          setError(partialMessage(failed));
          return;
        }
      }
      onCreated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Create failed';
      // The server's own hours check, in the reader's language.
      if (/in the past/i.test(msg)) { setError(vi ? 'Giờ này đã qua quá xa — kiểm tra lại ngày và sáng/chiều (AM/PM), hoặc chọn giờ muộn hơn.' : 'That time is too far in the past — check the date and AM/PM, or pick a later time.'); return; }
      setError(/^OUTSIDE_HOURS/.test(msg) ? (hoursMessage(form.startLocal, deskHoursCheck(form.startLocal, hours, vi), vi) || msg.replace(/^OUTSIDE_HOURS:\s*/, '')) : msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="bkf" style={bare ? { ...ui.card, margin: 0, padding: 0, border: 0, borderRadius: 0, boxShadow: 'none', minHeight: '100%', display: 'flex', flexDirection: 'column' } : { ...ui.card, marginBottom: 16, padding: 0, overflow: 'hidden' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        .bkf input, .bkf select { transition: border-color .12s ease, box-shadow .12s ease; }
        .bkf input:focus, .bkf select:focus { outline: none; border-color: #6366f1; box-shadow: 0 0 0 3px rgba(99,102,241,0.18); }
        .bkf input::placeholder { color: var(--c475569); }
      ` }} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '14px 20px', borderBottom: '1px solid var(--c334155)', ...(bare ? { position: 'sticky', top: 0, zIndex: 2, background: ui.card.background } : {}) }}>
        <span style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--c1e3a8a)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>📅</span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{t('bk.createBooking')}</div>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
            {form.startLocal ? `${wallLabel(form.startLocal, vi)}${serviceIds.length ? ' · ' : ''}` : ''}
            {serviceIds.length === 0
              ? t('bk.pickSvcFirst')
              : `${serviceIds.length} ${t('bk.servicesPicked')} · ${totalMinutes} min${endsAt ? ` · ${t('bk.endsAt')} ${endsAt}` : ''}${hasPrices && totalCents > 0 ? ` · ${formatPrice(totalCents, currency)}` : ''}`}
          </div>
        </div>
        {onCancel && (
          <button type="button" onClick={onCancel} aria-label={vi ? 'Đóng' : 'Close'}
            style={{ marginLeft: 'auto', width: 36, height: 36, borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 16, cursor: 'pointer', flexShrink: 0 }}>✕</button>
        )}
      </div>

      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18, ...(bare ? { flex: 1 } : {}) }}>
        <FormSection title={t('bk.secWho')} step={1} hint={vi ? 'gõ tên hoặc SĐT — khách cũ tự điền hết' : 'type a name or phone — a returning customer fills itself in'}>
          <CustomerPicker token={token} vi={vi} value={custValue} onChange={onCustomer} autoFocus={!initial?.firstName} />
          {form.customerPhone && !customerId && (
            <div style={{ marginTop: 6 }}>
              <NoShowWarning token={token} phone={form.customerPhone} vi={lang === 'vi'} />
              <RecordAlertByPhone token={token} phone={form.customerPhone} vi={lang === 'vi'} />
            </div>
          )}
          {askLocation && (
            <label style={{ display: 'block', marginTop: 12 }}>
              <FieldLabel raw={uiIndustry() === 'REAL_ESTATE' ? (vi ? 'Địa chỉ bất động sản cần xem (tuỳ chọn)' : 'Property to view (optional)') : (vi ? 'Địa chỉ làm dịch vụ (tuỳ chọn)' : 'Service address (optional)')} optionalWord={t('bk.optional')} />
              <input style={ui.input} value={form.location} maxLength={300} onChange={(e) => up('location', e.target.value)} placeholder={vi ? 'Số nhà, đường, quận…' : '123 Main St, City'} />
            </label>
          )}
        </FormSection>
        <FormSection title={partyN > 1 ? t('bk.secWhatGroup') : t('bk.secWhat')} step={2} hint={serviceIds.length ? `${serviceIds.length} ${t('bk.servicesPicked')} · ${totalMinutes}′${hasPrices ? ` · ${formatPrice(totalCents, currency)}` : ''}` : undefined}>
        {partyN > 1 && (
          <div style={{ border: '1px solid var(--c334155)', borderRadius: 10, background: 'var(--c0f172a)', padding: 12, marginBottom: 14 }}>
            <span style={{ ...ui.label, display: 'block', marginBottom: 8 }}>{t('bk.perPersonHint')}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {people.map((p, i) => {
                const label = i === 0
                  ? (form.customerFirstName.trim() || t('bk.you'))
                  : (p.name.trim() || `${t('bk.guestLabel')} ${i + 1}`);
                const n = p.serviceIds.length;
                const on = i === who;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setWho(i)}
                    style={{
                      border: `1px solid ${on ? '#6366f1' : n === 0 ? 'var(--c78350f)' : 'var(--c334155)'}`,
                      background: on ? 'var(--c312e81)' : 'var(--c0f172a)',
                      color: on ? 'var(--ce0e7ff)' : n === 0 ? 'var(--ink-warn)' : 'var(--ccbd5e1)',
                      borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    }}
                  >
                    {label} · {n === 0 ? t('bk.noSvcYet') : t('bk.svcCount').replace('{n}', String(n))}
                    {' · '}{staffOf(i) === '' ? (vi ? '⚡ tự chọn thợ' : '⚡ auto tech') : staffOf(i) === '__none' ? (vi ? 'chưa giao' : 'unassigned') : `💅 ${staffName(staffOf(i))}`}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 10, marginTop: 10, maxWidth: 680 }}>
              {who > 0 && (
                <label style={{ display: 'block' }}>
                  <FieldLabel raw={t('bk.guestName')} optionalWord={t('bk.optional')} />
                  <input
                    style={ui.input}
                    value={people[who]?.name ?? ''}
                    onChange={(e) => setPeople((ps) => ps.map((p, i) => (i === who ? { ...p, name: e.target.value } : p)))}
                    placeholder="Mai"
                  />
                </label>
              )}
              <label style={{ display: 'block' }}>
                <FieldLabel raw={vi ? `Thợ cho ${nameOf(who)}` : `Tech for ${nameOf(who)}`} optionalWord={t('bk.optional')} />
                {staffSelect(who)}
              </label>
            </div>
            {doubleBooked.length > 0 && (
              <div style={{ marginTop: 10, fontSize: 12, color: 'var(--ink-warn)' }}>
                ⚠️ {doubleBooked.map((d) => (vi ? `${d.name} đang được giao cho ${d.who.join(' và ')} cùng một giờ` : `${d.name} is given to ${d.who.join(' and ')} at the same time`)).join(' · ')}
                {vi ? ' — thợ không làm song song được thì chọn thợ khác hoặc để "Tự chọn".' : ' — pick another tech or "automatic" unless they can work both chairs.'}
              </div>
            )}
          </div>
        )}
        <ServicePicker
          services={services}
          selected={serviceIds}
          onToggle={toggleSvc}
          onSet={(ids) => setServiceIds(() => ids)}
          history={who === 0 ? hist : null}
          currency={currency}
          vi={vi}
          hideWalkInOnly
          label={partyN > 1 ? nameOf(who) : undefined}
        />
        </FormSection>
        <FormSection title={vi ? 'Giờ & thợ' : 'Time & technician'} step={3} hint={hist?.favoriteStaff && form.staffId === hist.favoriteStaff.id ? (vi ? `thợ quen ${hist.favoriteStaff.name} đã được chọn sẵn` : `${hist.favoriteStaff.name}, her usual tech, is preselected`) : undefined}>
          <div style={fieldGrid}>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel raw={t('bk.dateTime')} required optionalWord={t('bk.optional')} />
              {/* Only open days and opening hours, never a time already gone —
                  with how many technicians are free at each. See SlotPicker. */}
              <SlotPicker
                value={form.startLocal}
                onChange={(v) => up('startLocal', v)}
                rules={hours}
                salonTz={salonTz}
                vi={vi}
                isOwner={isOwner}
                minutes={longestMin}
                bookings={bookings}
                staff={staff}
                staffId={form.staffId}
              />
              {/* The picker reads the choice back; only a problem is repeated here
                  (an owner's out-of-hours time, or a salon with no hours set). */}
              {form.startLocal && (outside || offHours || !hasHours(hours)) && (
                <span style={{ display: 'block', marginTop: 5, fontSize: 12, fontWeight: 600, color: outside ? 'var(--ink-bad)' : offHours ? 'var(--ink-warn)' : 'var(--c94a3b8)' }}>
                  {outside || offHours ? `${outside ? '⚠' : '🌙'} ${hoursMessage(form.startLocal, hoursCheck, vi)}` : `🕒 ${wallLabel(form.startLocal, vi)}${ind(vi ? ' — giờ của tiệm' : ' — salon time')}`}
                </span>
              )}
              {form.startLocal && pastMin > 2 && (
                <span style={{ display: 'block', marginTop: 4, fontSize: 12, fontWeight: 600, color: tooOld ? 'var(--ink-bad)' : 'var(--ink-warn)' }}>
                  {tooOld ? '⚠ ' : '⏱ '}{pastText}
                </span>
              )}
              {hereAllowed && (
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 8, padding: '8px 10px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${hereNow ? 'rgba(34,197,94,0.55)' : 'var(--c334155)'}`, background: hereNow ? 'rgba(34,197,94,0.10)' : 'transparent' }}>
                  <input type="checkbox" checked={hereNow} onChange={(e) => setHereChoice(e.target.checked)} style={{ marginTop: 2, width: 17, height: 17, accentColor: '#16a34a', flexShrink: 0 }} />
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{ind(vi ? 'Khách đang ở tiệm (walk-in) — check-in luôn' : 'Customer is here now (walk-in) — check in')}</span>
                    <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.45 }}>{ind(vi ? 'Lịch tạo ra ở trạng thái “Đã đến” và lên sàn ngay, không để Chờ xác nhận.' : 'The booking is created as “Arrived” and goes on the floor — not left Pending.')}</span>
                  </span>
                </label>
              )}
              {outside && isOwner && (
                <button type="button" onClick={() => { setOverrideAt(form.startLocal); setError(null); }}
                  style={{ marginTop: 6, padding: '5px 10px', fontSize: 12, borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ccbd5e1)', cursor: 'pointer' }}>
                  {ind(vi ? 'Vẫn đặt ngày này (chủ tiệm)' : 'Book this day anyway (owner)')}
                </button>
              )}
            </div>
            <label>
              <FieldLabel raw={t('bk.partySize')} optionalWord={t('bk.optional')} hint={`👥 ${t('bk.partyHint')}`} />
              <input
                style={ui.input}
                type="number"
                min={1}
                max={10}
                value={form.partySize}
                onChange={(e) => up('partySize', e.target.value)}
              />
            </label>
            <label>
              <FieldLabel raw={partyN > 1 ? (vi ? `Thợ cho ${nameOf(0)} (người đặt)` : `Tech for ${nameOf(0)} (booker)`) : t('bk.assignStaff')} optionalWord={t('bk.optional')} />
              {staffSelect(0)}
              {partyN > 1 && <span style={{ display: 'block', fontSize: 12, color: 'var(--c94a3b8)', marginTop: 4 }}>{vi ? 'Thợ cho từng khách đi cùng: chọn ở mục Dịch vụ bên dưới.' : 'Each guest’s tech: pick it under Services below.'}</span>}
            </label>
          </div>
          {/* Capacity, shown the moment a time is picked. Amber when the party
              outgrows the free chairs — a warning, never a block. */}
          {freeStaff !== null && (staffShort || !hasHours(hours)) && (
            <div
              style={{
                marginTop: 10, fontSize: 12, lineHeight: 1.5, display: 'inline-flex', alignItems: 'center', gap: 6,
                color: staffShort ? 'var(--ink-warn)' : 'var(--c94a3b8)',
                background: staffShort ? '#2a1c06' : 'var(--c0f172a)',
                border: `1px solid ${staffShort ? 'var(--c78350f)' : 'var(--c334155)'}`,
                borderRadius: 999, padding: '6px 12px',
              }}
            >
              {staffShort
                ? `⚠️ ${t('bk.staffShort').replace('{free}', String(freeStaff.free)).replace('{n}', String(partyN))}`
                : `${freeStaff.free}/${freeStaff.total} ${t('bk.staffFree')}`}
            </div>
          )}
        </FormSection>

      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '13px 20px', borderTop: '1px solid var(--c334155)', background: 'var(--c0f172a)', ...(bare ? { position: 'sticky', bottom: 0, zIndex: 2, paddingBottom: 'calc(13px + env(safe-area-inset-bottom, 0px))' } : {}) }}>
        {noPhone === 'ask' && !error && (
          <div role="alert" style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--wash-amber)' }}>
            <span style={{ flex: 1, minWidth: 180, fontSize: 13, lineHeight: 1.45, color: 'var(--ink-warn)' }}>{askContactText(vi, !!customerId)}</span>
            <button type="button" disabled={submitting} onClick={() => void submit(null, true)} style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{skipContactText(vi)}</button>
          </div>
        )}
        {error
          ? <span style={{ color: 'var(--cf87171)', fontSize: 13, flex: 1, minWidth: 160 }}>{error}</span>
          : <span style={{ color: 'var(--c64748b)', fontSize: 12, flex: 1, minWidth: 160 }}>
              {serviceIds.length === 0 ? (vi ? 'Chọn dịch vụ để tiếp tục.' : 'Pick a service to continue.')
                : !form.startLocal ? (vi ? 'Chọn giờ hẹn.' : 'Pick a time.')
                : `${form.customerFirstName.trim() || (vi ? 'Khách' : 'Customer')} · ${people.reduce((n, p) => n + p.serviceIds.length, 0)} ${t('bk.servicesPicked')} · ${longestMin}′${hasPrices && totalCents > 0 ? ` · ${formatPrice(totalCents, currency)}` : ''}${endsAt ? ` · ${wallLabel(form.startLocal, vi)} → ${endsAt}` : ''}`}
            </span>}
        <button
          type="submit"
          disabled={submitting || people.some((p) => p.serviceIds.length === 0)}
          style={{ ...ui.primaryBtn, padding: '10px 22px', fontSize: 14, opacity: (submitting || people.some((p) => p.serviceIds.length === 0)) ? 0.5 : 1, cursor: (submitting || people.some((p) => p.serviceIds.length === 0)) ? 'not-allowed' : 'pointer' }}
        >
          {submitting ? t('bk.creating') : party ? (vi ? `+ Thêm khách còn thiếu (${party.failed.length})` : `+ Add the missing guests (${party.failed.length})`) : `+ ${hereNow ? (vi ? 'Tạo & check-in' : 'Create & check in') : t('bk.createBooking')}${partyN > 1 ? ` (${partyN})` : ''}`}
        </button>
        {party && !submitting && (
          <button type="button" onClick={() => { setParty(null); onCreated(); }} style={{ background: 'transparent', border: '1px solid var(--c334155)', borderRadius: 10, color: 'var(--ce2e8f0)', fontWeight: 600, cursor: 'pointer', padding: '10px 16px', fontSize: 14 }}>
            {vi ? 'Xong, để sau' : 'Done for now'}
          </button>
        )}
      </div>
    </form>
  );
}

// Section heading: a small caps label with a hairline running to the edge, so
// a long form reads as two short ones instead of a wall of inputs.
function FormSection({ title, step, hint, children }: { title: string; step?: number; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 11 }}>
        {step !== undefined && <span style={{ width: 24, height: 24, borderRadius: 999, background: '#6366f1', color: '#fff', fontSize: 12, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{step}</span>}
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{title}</span>
        {hint && <span style={{ fontSize: 12, color: 'var(--c94a3b8)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>· {hint}</span>}
        <span style={{ flex: 1, height: 1, background: 'var(--c334155)' }} />
      </div>
      {children}
    </div>
  );
}

// Labels come from i18n with "(optional)" baked in. Pull it out and show it as
// a quiet tag instead, so every label is the same short shape.
function FieldLabel({ raw, required, optionalWord, hint }: { raw: string; required?: boolean; optionalWord: string; hint?: string }) {
  const isOpt = /\((tuỳ chọn|tùy chọn|optional)\)/i.test(raw);
  const text = raw.replace(/\s*\((tuỳ chọn|tùy chọn|optional)\)\s*/i, '').trim();
  return (
    <span style={{ ...ui.label, display: 'flex', alignItems: 'center', gap: 6 }} title={hint}>
      {text}
      {required && <span style={{ color: 'var(--cf87171)', fontWeight: 600 }}>*</span>}
      {isOpt && !required && (
        <span style={{ fontSize: 11, color: 'var(--c64748b)', border: '1px solid var(--c334155)', borderRadius: 5, padding: '1px 5px', fontWeight: 600 }}>{optionalWord}</span>
      )}
    </span>
  );
}

const fieldGrid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(190px, 100%), 1fr))', gap: 12 };
