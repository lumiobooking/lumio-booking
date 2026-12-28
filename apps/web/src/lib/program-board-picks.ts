/**
 * rt731 — what is ticked when a salon owner opens the program page: only what
 * they said yes to themselves. CEO 28/12: "không mặc định … chỉ mở tiệm nào khi
 * họ xác nhận và nhân viên tự mở".
 */
export function startPicks(plays: { key: string }[], agreed: string[] | null | undefined): string[] {
  return agreed ? plays.filter((p) => agreed.includes(p.key)).map((p) => p.key) : [];
}
