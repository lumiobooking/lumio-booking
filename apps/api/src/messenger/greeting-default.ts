/**
 * rt321 — the "Get Started" hello when the owner wrote none: in the salon's
 * language. Customer-facing: the shop speaks as "em" to the customer
 * ("anh/chị") — never the other way round. Pure.
 */
export function greetingDefault(o: { vi: boolean; mode: 'sales' | 'booking'; agentName: string | null; shop: string | null; bizIntro: string | null }): string {
  const agent = String(o.agentName ?? '').trim();
  const intro = String(o.bizIntro ?? '').trim();
  if (o.vi) {
    const shop = String(o.shop ?? '').trim() || (o.mode === 'sales' ? 'Lumio' : 'tiệm');
    const who = agent ? `em là ${agent} bên ${shop}` : `${shop} xin chào anh/chị`;
    return o.mode === 'sales'
      ? `Dạ chào anh/chị 👋 ${agent ? who : `${shop} xin chào`}${intro ? ` — ${intro}` : ''}. Em có thể giúp gì cho tiệm của anh/chị ạ?`
      : `Dạ chào anh/chị 👋 ${agent ? `${who}.` : `Cảm ơn anh/chị đã nhắn ${shop}.`} Em đặt lịch cho anh/chị ngay tại đây được ạ — anh/chị muốn làm dịch vụ nào ạ?`;
  }
  const who = agent ? `I'm ${agent} from` : 'Welcome to';
  return o.mode === 'sales'
    ? `Hi! 👋 ${who} ${String(o.shop ?? '').trim() || 'Lumio'}${intro ? ` — ${intro}` : ''}. How can we help your business today?`
    : `Hi! 👋 ${who} ${String(o.shop ?? '').trim() || 'our salon'}. I can book your appointment right here — which service would you like?`;
}
