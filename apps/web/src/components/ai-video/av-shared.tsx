"use client";

import { AV_STATUS_VI, type AvStatus } from "@/lib/ai-video/script";
import { avFetch } from "@/components/ai-video/av-lumio";

export { avFetch };

// Mảnh giao diện + hàm nhỏ dùng chung cho các màn AI Video.

const STATUS_CLS: Record<AvStatus, string> = {
  draft: "bg-[#f2f4f7] text-[#475467]",
  processing: "bg-[#eff6ff] text-[#175cd3]",
  ready: "bg-[#fffaeb] text-[#b54708]",
  in_review: "bg-[#f4f3ff] text-[#6941c6]",
  approved: "bg-[#ecfdf3] text-[#067647]",
  done: "bg-[#ecfdf3] text-[#067647]",
  failed: "bg-[#fef3f2] text-[#b42318]",
};

export function StatusPill({ status }: { status: AvStatus }) {
  return <span className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2 text-[12px] font-semibold ${STATUS_CLS[status]}`}>{AV_STATUS_VI[status]}</span>;
}

export const inputCls = "h-10 w-full rounded-lg border border-[#d0d5dd] bg-white px-3 text-base text-[#101828] outline-none placeholder:text-[#98a2b3] focus:border-[#1e77d8] focus:shadow-[0_0_0_3px_#eff6ff] sm:h-9 sm:text-[14px]";
export const areaCls = "w-full rounded-lg border border-[#d0d5dd] bg-white px-3 py-2 text-base text-[#101828] outline-none placeholder:text-[#98a2b3] focus:border-[#1e77d8] focus:shadow-[0_0_0_3px_#eff6ff] sm:text-[14px]";
export const labelCls = "mb-1 block text-[12.5px] font-semibold text-[#475467]";
export const btnSm = "inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-[7px] border border-[#d0d5dd] bg-white px-2.5 text-[12.5px] font-semibold text-[#344054] hover:bg-[#f9fafb] disabled:opacity-50";

export const fmtBytes = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${Math.round(n / 1024 ** 2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const fmtUsd = (n: number) => `$${n < 0.1 ? n.toFixed(3) : n.toFixed(2)}`;

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Gọi API nội bộ, luôn trả về kết quả rõ ràng (không ném lỗi). rt350: qua bộ chuyển avFetch sang API của Lumio. */
export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<ApiResult<T>> {
  try {
    const res = await avFetch(url, { method: init?.method ?? "GET", body: init?.body !== undefined ? JSON.stringify(init.body) : undefined });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, error: j.error || `Lỗi máy chủ (HTTP ${res.status}).` };
    return { ok: true, data: j as T };
  } catch {
    return { ok: false, error: "Mất kết nối — kiểm tra mạng rồi thử lại." };
  }
}

export function Notice({ kind, children }: { kind: "ok" | "err" | "warn"; children: React.ReactNode }) {
  const cls = kind === "ok" ? "border-[#abefc6] bg-[#ecfdf3] text-[#067647]" : kind === "err" ? "border-[#fecdca] bg-[#fef3f2] text-[#b42318]" : "border-[#fedf89] bg-[#fffaeb] text-[#b54708]";
  return <div className={`rounded-lg border px-3 py-2 text-[13.5px] leading-5 ${cls}`}>{children}</div>;
}
