// =====================================================================
// CỨU JSON BỊ CẮT: AI trả lời quá dài -> bị cắt giữa chừng. Thay vì hỏng cả video,
// cắt về phần tử TRỌN VẸN cuối cùng rồi đóng ngoặc lại. Trả null nếu không cứu được.
// =====================================================================

export function repairTruncatedJson(text: string): unknown | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  const s = text.slice(start);
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  // vị trí cắt an toàn: ngay sau 1 giá trị trọn vẹn trong mảng / đối tượng (trước dấu phẩy) + trạng thái ngoặc lúc đó
  let safe = -1;
  let safeStack: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{" || c === "[") stack.push(c);
    else if (c === "}" || c === "]") {
      stack.pop();
      if (!stack.length) {
        // JSON trọn vẹn
        try {
          return JSON.parse(s.slice(0, i + 1));
        } catch {
          return null;
        }
      }
      safe = i + 1;
      safeStack = [...stack];
    } else if (c === ",") {
      safe = i;
      safeStack = [...stack];
    }
  }
  if (safe < 0) return null;
  let body = s.slice(0, safe).replace(/,\s*$/, "");
  // cắt ngay sau 1 khoá chưa có giá trị ("key":) -> bỏ khoá đó
  body = body.replace(/,?\s*"[^"]*"\s*:\s*$/, "");
  const close = [...safeStack].reverse().map((x) => (x === "{" ? "}" : "]")).join("");
  try {
    return JSON.parse(body + close);
  } catch {
    return null;
  }
}
