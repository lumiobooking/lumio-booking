/**
 * The AI office's team (rt329, unannounced).
 *
 * Who the salon "hires": ten named assistants, each standing for work the
 * product already does (or will do), so the owner sees a team rather than a
 * list of settings. Names and jobs live here, in code, the same for every
 * salon; a salon's own choice for one of them (how much it may do alone,
 * on/off) is an `ai_agents` row scoped by tenantId.
 *
 * `status` is honest about what exists: 'live' means a working module stands
 * behind the name today; 'soon' means the desk is drawn but the work is not
 * built yet, and the screen says so rather than pretending.
 */

export const AGENT_KEYS = ['thu', 'lan', 'ha', 'vy', 'may', 'ngoc', 'khoa', 'tu', 'nam', 'kim'] as const;
export type AgentKey = (typeof AGENT_KEYS)[number];

/** How much an assistant may do without asking. Every assistant starts at 'ask'. */
export const AUTONOMY = ['ask', 'small', 'auto'] as const;
export type Autonomy = (typeof AUTONOMY)[number];
export const DEFAULT_AUTONOMY: Autonomy = 'ask';

export type Room = 'owner' | 'marketing' | 'phone' | 'front' | 'floor' | 'stock';
export type Industry = 'salon' | 'restaurant';

export interface AgentDef {
  key: AgentKey;
  name: string;
  room: Room;
  color: string;
  status: 'live' | 'soon';
  /** The highest level the owner may pick. Spending money never goes past 'small'. */
  maxAutonomy: Autonomy;
  role: Record<Industry, string>;
  does: Record<Industry, string[]>;
  /** Where the owner goes to see this assistant's real work today. */
  href: string;
}

export const AGENTS: AgentDef[] = [
  {
    key: 'thu', name: 'Thư', room: 'owner', color: '#2A9D8F', status: 'live', maxAutonomy: 'small', href: '/salon/office/brief',
    role: { salon: 'Trợ lý CEO', restaurant: 'Trợ lý CEO' },
    does: {
      salon: ['Báo cáo 8h sáng', 'Gom việc cần duyệt', 'Nhắc việc còn tồn'],
      restaurant: ['Báo cáo 8h sáng', 'Gom việc cần duyệt', 'Nhắc việc còn tồn'],
    },
  },
  {
    key: 'lan', name: 'Lan', room: 'front', color: '#7A5AF8', status: 'live', maxAutonomy: 'auto', href: '/salon/front-desk',
    role: { salon: 'Tiếp đón', restaurant: 'Đặt bàn' },
    does: {
      salon: ['Check-in khách', 'Thu tiền', 'Nhắc lịch hẹn'],
      restaurant: ['Nhận đặt bàn', 'Đón khách', 'Thu tiền'],
    },
  },
  {
    key: 'ha', name: 'Hà', room: 'phone', color: '#3B82F6', status: 'live', maxAutonomy: 'auto', href: '/salon/voice',
    role: { salon: 'Tổng đài', restaurant: 'Tổng đài' },
    does: {
      salon: ['Nghe gọi 24/7', 'Đặt lịch qua điện thoại', 'Ghi việc cần gọi lại'],
      restaurant: ['Nghe gọi 24/7', 'Đặt bàn qua điện thoại', 'Ghi việc cần gọi lại'],
    },
  },
  {
    key: 'vy', name: 'Vy', room: 'phone', color: '#0EA5A4', status: 'live', maxAutonomy: 'auto', href: '/salon/inbox',
    role: { salon: 'Chăm sóc khách', restaurant: 'Chăm sóc khách' },
    does: {
      salon: ['Trả lời chat', 'Soạn trả lời đánh giá Google', 'Mời khách lâu chưa quay lại'],
      restaurant: ['Trả lời chat', 'Soạn trả lời đánh giá Google', 'Mời khách lâu chưa quay lại'],
    },
  },
  {
    key: 'may', name: 'Mây', room: 'marketing', color: '#D9467A', status: 'live', maxAutonomy: 'small', href: '/salon/approve-posts',
    role: { salon: 'Viết bài', restaurant: 'Viết bài' },
    does: {
      salon: ['Lên kế hoạch tuần', 'Viết bài Facebook, Instagram', 'Gửi tiệm duyệt trước khi đăng'],
      restaurant: ['Lên kế hoạch tuần', 'Viết bài món mới, khuyến mãi', 'Gửi tiệm duyệt trước khi đăng'],
    },
  },
  {
    key: 'ngoc', name: 'Ngọc', room: 'marketing', color: '#0EA5E9', status: 'live', maxAutonomy: 'small', href: '/salon/office/studio',
    role: { salon: 'Ảnh, video', restaurant: 'Ảnh, video' },
    does: {
      salon: ['Làm ảnh bài đăng từ ảnh của tiệm', 'Dựng video dọc 9:16 từ ảnh', 'Tải về để sửa thêm trong CapCut'],
      restaurant: ['Làm ảnh món, thực đơn từ ảnh của quán', 'Dựng video dọc 9:16 từ ảnh', 'Tải về để sửa thêm trong CapCut'],
    },
  },
  {
    key: 'khoa', name: 'Khoa', room: 'marketing', color: '#F59E0B', status: 'live', maxAutonomy: 'small', href: '/salon/office/marketing',
    role: { salon: 'Quảng cáo', restaurant: 'Quảng cáo' },
    does: {
      salon: ['Xin duyệt ngân sách quảng cáo', 'Theo dõi chi tiêu với ngân sách đã duyệt', 'Báo khi quảng cáo chưa ra khách'],
      restaurant: ['Xin duyệt ngân sách quảng cáo', 'Theo dõi chi tiêu với ngân sách đã duyệt', 'Báo khi quảng cáo chưa ra khách'],
    },
  },
  {
    key: 'tu', name: 'Tú', room: 'marketing', color: '#8B5CF6', status: 'live', maxAutonomy: 'auto', href: '/salon/reports',
    role: { salon: 'Báo cáo', restaurant: 'Báo cáo' },
    does: {
      salon: ['Doanh thu theo ngày', 'Khách mới, khách quay lại', 'Nguồn khách'],
      restaurant: ['Doanh thu theo ngày', 'Món bán chạy', 'Nguồn khách'],
    },
  },
  {
    key: 'nam', name: 'Nam', room: 'floor', color: '#B7791F', status: 'live', maxAutonomy: 'auto', href: '/salon/calendar',
    role: { salon: 'Lịch, chia tua', restaurant: 'Xếp bàn' },
    does: {
      salon: ['Xếp lịch cho thợ', 'Chia tua công bằng', 'Báo giờ trống'],
      restaurant: ['Xếp bàn', 'Báo bàn trống', 'Gộp, tách bàn'],
    },
  },
  {
    key: 'kim', name: 'Kim', room: 'stock', color: '#10A37F', status: 'live', maxAutonomy: 'small', href: '/salon/inventory',
    role: { salon: 'Vật tư', restaurant: 'Bếp, nguyên liệu' },
    does: {
      salon: ['Tự trừ vật tư khi làm dịch vụ', 'Báo sắp hết', 'Gợi ý đặt hàng'],
      restaurant: ['Trừ nguyên liệu khi bán món', 'Báo sắp hết', 'Gợi ý đặt hàng'],
    },
  },
];

export function isAgentKey(v: unknown): v is AgentKey {
  return typeof v === 'string' && (AGENT_KEYS as readonly string[]).includes(v);
}

export function isAutonomy(v: unknown): v is Autonomy {
  return typeof v === 'string' && (AUTONOMY as readonly string[]).includes(v);
}

/** The level actually allowed: never above the assistant's ceiling. */
export function clampAutonomy(key: AgentKey, wanted: Autonomy): Autonomy {
  const def = AGENTS.find((a) => a.key === key)!;
  return AUTONOMY.indexOf(wanted) > AUTONOMY.indexOf(def.maxAutonomy) ? def.maxAutonomy : wanted;
}

/** Task kinds an assistant may leave, and the one each belongs to. */
export const TASK_KINDS: Record<string, AgentKey> = {
  post: 'may',
  media: 'ngoc',
  ad_budget: 'khoa',
  ads_alert: 'khoa',
  reply: 'vy',
  callback: 'ha',
  stock: 'kim',
  note: 'thu',
  assignment: 'thu',
};

/**
 * rt335: what each assistant's level actually governs today (autonomy.ts).
 * An assistant with none works live with customers (calls, chats, the desk)
 * and has nothing to hold back — its card says so instead of offering a
 * switch that would do nothing.
 */
export const LEVEL_CONTROLS: Partial<Record<AgentKey, { vi: string; en: string }>> = {
  may: { vi: 'Đăng bài lên Facebook, Instagram, Google', en: 'Publishing posts to Facebook, Instagram, Google' },
  vy: { vi: 'Tự gửi trả lời đánh giá Google', en: 'Posting Google review replies by itself' },
  thu: { vi: 'Đưa bản nháp việc anh/chị giao lên bảng của đội', en: 'Putting drafts of your jobs on the team board' },
};

