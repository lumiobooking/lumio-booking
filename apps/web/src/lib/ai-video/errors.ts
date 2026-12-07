// Lỗi kỹ thuật của AI Video -> câu dễ hiểu + việc cần làm tiếp (hiện cho nhân viên). Chi tiết gốc giữ để rê chuột xem.

export function friendlyAvError(raw: string | null | undefined): { text: string; next: string } {
  const r = String(raw ?? "");
  if (/cắt giữa chừng|quá dài/i.test(r)) return { text: "AI viết kịch bản quá dài nên bị cắt.", next: "Bấm ✨ Dựng lại. Nếu vẫn lỗi: viết yêu cầu ngắn gọn hơn hoặc bớt số clip." };
  if (/quá lâu|hết \d+ giây|timeout|abort/i.test(r)) return { text: "AI phản hồi quá lâu.", next: "Bấm ✨ Dựng lại sau ít phút." };
  if (/credit|balance|từ chối khoá|api key|khoá claude|anthropic từ chối/i.test(r)) return { text: "Tài khoản AI hết tiền hoặc khoá không hợp lệ.", next: "Báo admin kiểm tra Admin → Cài đặt & AI, rồi bấm ✨ Dựng lại." };
  if (/overloaded|quá tải|529|rate limit/i.test(r)) return { text: "Máy chủ AI đang quá tải.", next: "Thử lại sau vài phút." };
  if (/Không tách được lời|tách lời/i.test(r)) return { text: "Không nghe được lời nói trong 1 file.", next: "Kiểm tra file có tiếng không, tải lại file đó rồi bấm ✨ Dựng lại." };
  if (/Không tìm thấy file|tải lại file/i.test(r)) return { text: "Có file chưa tải lên đầy đủ.", next: "Tải lại file bị thiếu rồi bấm ✨ Dựng lại." };
  if (/giọng đọc|không có hình|Không có lời nói/i.test(r)) return { text: r.split(/[.!]/)[0] + ".", next: "Tải thêm clip / ảnh rồi bấm ✨ Dựng lại." };
  if (/kẹt|dừng giữa chừng/i.test(r)) return { text: "Lần dựng trước bị dừng giữa chừng.", next: "Bấm ✨ Dựng lại." };
  return { text: "AI chưa lập được kịch bản hợp lệ.", next: "Bấm ✨ Dựng lại; nếu lỗi lặp lại, ghi rõ yêu cầu hơn (thứ tự cảnh, đoạn cần giữ)." };
}
