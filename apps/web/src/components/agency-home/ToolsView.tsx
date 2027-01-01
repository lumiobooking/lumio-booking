/** rt756 — "Công cụ": the pages used now and then, each with what it is for. */
import { T, card } from '../rollout/rollout-ui';
import { title } from './parts';

const TOOLS: [string, string, string, boolean?][] = [
  ['/agency/my-day', 'Việc của tôi hôm nay', 'Bài lỗi, đánh giá thấp, yêu cầu sửa ở các tiệm trong nhóm'], ['/agency/today', 'Hàng đợi sản xuất', 'Bài đăng, story, ưu đãi, hồ sơ Google của mọi tiệm'], ['/agency/reports', 'Báo cáo tháng', 'Chốt số và gửi báo cáo cho tiệm'],
  ['/agency/table', 'Bảng chi tiết', 'Booking, ads, gói, nhóm của từng tiệm; lọc nhiều mục và giao nhóm hàng loạt'], ['/agency/google-book', 'Nút Google', 'Nút đặt lịch trên Google của từng tiệm'], ['/agency/music', 'Nhạc video', 'Kho nhạc dùng cho video'],
  ['/agency/render-station', 'Máy dựng', 'Để mở trên máy luôn bật: dựng ảnh bìa và video tự động'], ['/agency/autopilot-qa', 'Kiểm tra bài tự động', 'Xem trước bài do hệ thống lên lịch'], ['/super-admin/ai-fleet', 'Sức khoẻ AI', 'AI trả lời tin nhắn của từng tiệm nhanh hay chậm', true],
];
export function ToolsView({ boss }: { boss: boolean }) {
  return <><h1 style={title}>Công cụ</h1><section style={{ ...card, paddingTop: 4, paddingBottom: 4 }}>{TOOLS.filter((t) => boss || !t[3]).map(([href, name, sub], i) => <a key={href} href={href} style={{ color: T.ink, textDecoration: 'none', borderTop: i ? `1px solid ${T.line}` : 'none', minHeight: 60, padding: '8px 0', boxSizing: 'border-box', display: 'flex', flexWrap: 'wrap', gap: '2px 16px', alignItems: 'center' }}><b style={{ fontWeight: 600, width: 210 }}>{name}</b><span style={{ color: T.mute, fontSize: 14, flex: '1 1 260px' }}>{sub}</span></a>)}</section></>;
}
