/**
 * The confirmation link goes out because we send it, not because the model
 * remembered to.
 *
 * WHAT HAPPENED
 *
 * After a successful booking the tool result told the model: "share this link
 * so they can view or cancel their appointment: <url>". The model replied
 * "You're all set for Nail Design on Thursday, September 3rd at 2 PM!
 * Confirmation is on the way. 🎉" — warm, correct, and with no link in it. The
 * customer had no way to see, confirm or cancel what had just been booked.
 *
 * That is not a bad model. It is a bad place to put a requirement. Everything
 * inside a tool result is a suggestion to a system that is free to paraphrase;
 * anything that MUST reach the customer has to be appended by code after the
 * model has finished talking. The model still writes the warm sentence — it is
 * better at that than a template — and we attach the one thing that cannot be
 * left out.
 *
 * Appended as a bare URL on its own line, deliberately. The reply may be in
 * Vietnamese, English or a mix of both depending on what the customer wrote,
 * and a URL is the only thing that reads correctly in all of them. Messenger
 * turns it into a tappable preview either way.
 */
export function withBookingLink(text: string, url?: string | null): string {
  const body = String(text ?? '').trim();
  const link = String(url ?? '').trim();
  if (!link) return body;
  // The model DID include it — adding it twice looks like a glitch and invites
  // the customer to wonder which of the two links is the real one.
  if (body.includes(link)) return body;
  return body ? `${body}\n${link}` : link;
}

/**
 * rt662 — LINK OR PHONE: THE SALON DECIDES, AND THE ASSISTANT IS TOLD WHICH.
 *
 * Two things were wrong. The assistant was never given the salon's booking page address, so an owner's "always send
 * the booking link" had nothing true to send. And the appointment link above is attached by code AFTER the owner's
 * instructions are checked, so an owner's "never send links" could not stop it. The salon's choice is now a switch
 * (brain.booking.sendLinks) read here, not something inferred from free text:
 *   on   → the booking page's real address is in the prompt, with when to send it;
 *   off  → no address is in the prompt, the model is told to send no link and to give the phone, and the code
 *          attaches nothing (linkToAttach).
 * `null` (the sales page, or a salon with no brain) says nothing, as before.
 */
export function linkLines(sendLinks: boolean | null, bookingPage: string | null | undefined, phone: string | null | undefined): string[] {
  if (sendLinks === null) return [];
  const url = String(bookingPage ?? '').trim();
  const tel = String(phone ?? '').trim();
  if (sendLinks) {
    return url
      ? [`Online booking page: ${url} — the ONLY booking link you may send, exactly as written. Send it when the customer asks for a link or wants to book by themselves; never invent or shorten a link.`]
      : [];
  }
  return [
    'LINKS: this salon does not send links in chat. Never send any web address (no booking page, no website, no "view your appointment" link), even when asked for one.',
    tel
      ? `When the customer wants to book by themselves, change or check an appointment, or reach the salon, give the salon phone: ${tel}.`
      : 'When the customer wants to reach the salon, say the staff will contact them; do not invent a phone number.',
  ];
}

/** What the code may attach after a booking: nothing when the salon sends no links. */
export function linkToAttach(sendLinks: boolean | null, url: string | null | undefined): string | null {
  return sendLinks === false ? null : (url ?? null);
}
