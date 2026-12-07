/**
 * rt350: the agency tool's type & button scale (Tailwind class strings), used
 * only by the ported AI Video editor — styled by components/ai-video/av-studio.css.
 */
export const T = {
  name: "text-[19px] leading-[26px] sm:text-[20px] sm:leading-7 font-semibold tracking-[-0.01em] text-[#101828]",
  h: "text-[16px] leading-6 sm:text-[15px] sm:leading-[22px] font-semibold text-[#101828]",
  body: "text-[15px] leading-6 sm:text-[14px] sm:leading-[22px] text-[#344054]",
  val: "text-[15px] leading-6 sm:text-[14px] sm:leading-[22px] font-medium text-[#101828]",
  meta: "text-[14px] leading-[21px] sm:text-[13px] sm:leading-5 text-[#475467]",
  lab: "text-[13px] leading-[19px] sm:text-[12px] sm:leading-[18px] font-medium text-[#667085]",
  act: "text-[14px] leading-[21px] sm:text-[13px] sm:leading-5 font-semibold text-[#1e77d8] hover:text-[#175cd3] whitespace-nowrap",
} as const;

export const UI = {
  card: "rounded-xl border border-[#eaecf0] bg-white shadow-[0_1px_2px_rgba(16,24,40,.05)]",
  head: "flex items-center gap-2 border-b border-[#eaecf0] px-4 py-3.5 sm:px-5",
  row: "border-t border-[#eaecf0] px-4 py-3 first:border-t-0 sm:px-5",
  btn: "inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d0d5dd] bg-white px-3.5 text-[15px] font-semibold text-[#344054] shadow-[0_1px_2px_rgba(16,24,40,.05)] hover:bg-[#f9fafb] sm:h-9 sm:text-[14px] disabled:opacity-50",
  btnPri: "inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1e77d8] bg-[#1e77d8] px-3.5 text-[15px] font-semibold text-white shadow-[0_1px_2px_rgba(16,24,40,.05)] hover:bg-[#175cd3] sm:h-9 sm:text-[14px] disabled:opacity-50",
} as const;
