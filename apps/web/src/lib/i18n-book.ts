import { industryText, isIndustryKey, type IndustryKey } from './ui-industry';
/**
 * Wording for the page CUSTOMERS book on.
 *
 * Deliberately separate from the staff dictionary, and driven by a different
 * signal. Staff read the language they picked in the header; a customer never
 * picks anything, so the page follows the SALON's country. A shop in Vietnam
 * serves Vietnamese customers whatever browser they walk in with, and a shop in
 * Texas must keep showing exactly the English page it shows today.
 *
 * Anything not translated falls through to the English text, so a missing key
 * degrades to what the page said before rather than to a blank.
 */
export type BookLang = 'en' | 'vi';

/** Country → the language its customers read. Unknown country → English, which
 *  is what every salon currently running gets. */
export function bookLangForCountry(country?: string | null): BookLang {
  return String(country || '').trim().toUpperCase() === 'VN' ? 'vi' : 'en';
}

const VI: Record<string, string> = {
  // online deposit / pay-now after booking
  'Almost done — pay the deposit': 'Sắp xong — vui lòng đặt cọc',
  'Almost done — complete the payment': 'Sắp xong — vui lòng thanh toán',
  'Deposit {amount} not paid yet': 'Chưa đặt cọc {amount}',
  'Payment {amount} not paid yet': 'Chưa thanh toán {amount}',
  'Your time is held for {minutes} minutes. If the deposit is not paid by then, the booking is cancelled automatically.': 'Giờ của bạn được giữ {minutes} phút. Nếu chưa đặt cọc trong thời gian này, lịch hẹn sẽ tự động huỷ.',
  'Opening secure payment…': 'Đang mở trang thanh toán an toàn…',
  'Checking payment…': 'Đang kiểm tra thanh toán…',
  'Payment window open — reopen it': 'Cửa sổ thanh toán đang mở — mở lại',
  'Pay {amount} now': 'Thanh toán {amount} ngay',
  'The payment could not start (error {code}).': 'Không mở được thanh toán (lỗi {code}).',
  'The payment page did not open. Please try again.': 'Trang thanh toán không mở được. Vui lòng thử lại.',
  'The secure payment window could not load. Check your connection or turn off ad blockers, then try again.': 'Không tải được cửa sổ thanh toán. Kiểm tra kết nối hoặc tắt chặn quảng cáo rồi thử lại.',
  'The payment was not completed.': 'Thanh toán chưa hoàn tất.',
  'We have not received the payment yet.': 'Chúng tôi chưa nhận được thanh toán.',
  // group booking — the cart lists every person
  'You': 'Bạn',
  'Guest {n}': 'Khách {n}',
  'Guest {n} name (optional)': 'Tên khách {n} (không bắt buộc)',
  'No services yet — tap to pick': 'Chưa chọn dịch vụ — chạm để chọn',
  'Total · group of {n}': 'Tổng · nhóm {n} người',
  'Total · {n} visits': 'Tổng · {n} lượt',
  'group of {n}': 'nhóm {n} người',
  '{n} visits': '{n} lượt',
  'Duration': 'Thời gian',
  'everyone at the same time': 'mọi người cùng lúc',
  // ---- steps -------------------------------------------------------------
  'Services': 'Dịch vụ',
  'Nail tech': 'Thợ',
  'Time': 'Giờ',
  'Confirm': 'Xác nhận',
  'Table': 'Bàn',
  'Details': 'Thông tin',

  // ---- service picking ---------------------------------------------------
  'Pick a service to start': 'Chọn dịch vụ để bắt đầu',
  'Tap + to add a service. You can pick more than one.': 'Bấm + để thêm dịch vụ. Có thể chọn nhiều dịch vụ.',
  'Tap + on any service. You can add more than one.': 'Bấm + ở dịch vụ bất kỳ. Có thể chọn nhiều dịch vụ.',
  'Search a service…': 'Tìm dịch vụ…',
  'Select a service': 'Chọn dịch vụ',
  'Nothing found.': 'Không tìm thấy dịch vụ nào.',
  // The service description opens and closes in place. English is the source
  // string because the page follows the SALON's country, not the reader's —
  // a Texas shop must keep showing exactly the English page it shows today.
  'Show more': 'Xem thêm',
  'Show less': 'Thu gọn',
  'Bringing friends?': 'Đi cùng bạn bè?',
  "Who's coming?": 'Ai sẽ đến?',
  'Just me': 'Chỉ mình tôi',
  'Me + friends': 'Tôi + bạn bè',
  'Save {p}% · {n}+': 'Giảm {p}% · từ {n} người',
  'Remove your friends and their services?': 'Bỏ bạn bè và các dịch vụ họ đã chọn?',
  'Add guest': 'Thêm người',
  'Popular': 'Phổ biến',
  'Total': 'Tổng cộng',
  "Times are the salon's local time ({city}, now {time} there).": 'Giờ hiển thị là giờ địa phương của tiệm ({city}, bây giờ ở tiệm là {time}).',
  '{city} time': 'giờ {city}',
  'Prices are before {percent}% VAT': 'Giá chưa gồm {percent}% VAT',
  'VAT {percent}%': 'VAT {percent}%',
  'Total incl. VAT': 'Tổng gồm VAT',
  '+ {percent}% VAT at checkout': '+ {percent}% VAT khi thanh toán',
  'VAT is added when you pay at the salon': 'VAT được cộng khi thanh toán tại tiệm',
  'Cash price': 'Giá tiền mặt',
  'Card price': 'Giá thẻ',

  // ---- reassurance panel -------------------------------------------------
  'Book any time': 'Đặt lịch bất cứ lúc nào',
  'Open 24/7 online — even when the shop is closed.': 'Đặt online 24/7 — kể cả khi tiệm đã đóng cửa.',
  'Instant confirmation': 'Xác nhận ngay',
  'You get a text the moment your spot is held.': 'Có tin nhắn ngay khi chỗ của bạn được giữ.',
  'Pick your tech': 'Chọn thợ',
  'Choose the person you always go to, or let us match you.': 'Chọn thợ quen của bạn, hoặc để tiệm sắp xếp.',
  'Pay how you like': 'Thanh toán tuỳ ý',
  'Online now, or at the shop when you arrive.': 'Trả online ngay, hoặc trả tại tiệm khi đến.',

  // ---- times -------------------------------------------------------------
  'Choose the time after your service ✨': 'Chọn giờ sau khi đã chọn dịch vụ ✨',
  'No times left on this day. Try the next one.': 'Ngày này đã hết giờ trống. Thử ngày kế tiếp.',
  '{name} has no free time on this day. Looking for the next one…': '{name} không còn giờ trống ngày này. Đang tìm ngày gần nhất…',
  '{name} has no free time on this day.': '{name} không còn giờ trống ngày này.',
  '{name} is next free on {date}.': '{name} có giờ trống gần nhất vào {date}.',
  'See times on {date}': 'Xem giờ ngày {date}',
  'Choose another time': 'Chọn giờ khác',
  'Show more times': 'Xem thêm giờ',
  'See all times': 'Xem tất cả giờ trống',
  '{name} booked {service}': '{name} đã đặt {service}',
  'with {staff} at {salon}': 'với {staff} tại {salon}',
  'at {salon}': 'tại {salon}',
  'New 5-star review': 'Đánh giá 5 sao mới',
  '{name} is a returning client': '{name} là khách quen',
  '{name} visited {salon}': '{name} đã đến {salon}',
  'Book your visit today': 'Đặt lịch của bạn ngay hôm nay',
  'SUGGESTED FOR YOU': 'GỢI Ý CHO BẠN',
  'Soonest': 'Sớm nhất',
  'No waiting': 'Không phải chờ',
  'After work': 'Sau giờ làm',
  'No payment needed now': 'Chưa cần thanh toán',
  'Free reschedule up to {h}h before': 'Đổi lịch miễn phí trước {h} giờ',
  'Free reschedule online': 'Đổi lịch miễn phí online',
  'Pick a date': 'Chọn ngày',
  'Your details stay filled in.': 'Thông tin của bạn vẫn được giữ.',
  'Or go back and choose another technician.': 'Hoặc quay lại chọn thợ khác.',
  '{name} has no free time in the next 6 weeks. Go back and choose another technician, or join the waitlist.': '{name} không còn giờ trống trong 6 tuần tới. Quay lại chọn thợ khác hoặc vào danh sách chờ.',
  'Join the waitlist': 'Vào danh sách chờ',
  'First one free at your time': 'Có chỗ trống đúng giờ bạn muốn là báo ngay',
  'Today': 'Hôm nay',
  'Tomorrow': 'Ngày mai',
  'Any technician': 'Thợ nào cũng được',
  'No technician lists ': 'Chưa có thợ nào nhận ',

  // ---- customer details --------------------------------------------------
  'First name': 'Tên',
  'Last name': 'Họ',
  'Phone': 'Số điện thoại',
  'Email': 'Email',
  'Birthday': 'Sinh nhật',
  'Notes': 'Ghi chú',
  'People': 'Số người',
  'Name': 'Họ tên',

  // ---- validation --------------------------------------------------------
  'Enter a valid email address.': 'Email chưa hợp lệ.',
  'Enter a valid phone number (8–15 digits).': 'Số điện thoại chưa hợp lệ (8–15 chữ số).',
  'Please enter your first name.': 'Vui lòng nhập tên của bạn.',
  'Please enter your phone number.': 'Vui lòng nhập số điện thoại.',

  // ---- actions and outcome ----------------------------------------------
  'Book': 'Đặt lịch',
  'Booking…': 'Đang đặt…',
  'Back': 'Quay lại',
  'Next': 'Tiếp tục',
  'Continue': 'Tiếp tục',
  'Book another': 'Đặt thêm lịch',
  'Follow us': 'Theo dõi tiệm',
  'Payment: ': 'Thanh toán: ',
  'Pay online': 'Trả online',
  'Pay at the shop': 'Trả tại tiệm',

  // ---- clock, calendar and duration --------------------------------------
  // Vietnam reads a 24-hour clock, so "5:30 CH" is wrong twice over: the words
  // are borrowed and the format is American. The locale below drives both.
  'today': 'hôm nay',
  'tomorrow': 'ngày mai',
  'Sunday': 'Chủ Nhật',
  'Monday': 'Thứ Hai',
  'Tuesday': 'Thứ Ba',
  'Wednesday': 'Thứ Tư',
  'Thursday': 'Thứ Năm',
  'Friday': 'Thứ Sáu',
  'Saturday': 'Thứ Bảy',
  '{h}h': '{h} giờ',
  '{m}min': '{m} phút',
  '0min': '0 phút',

  // ---- the opening line at the top of the page ---------------------------
  'Next opening {when} at {time}': 'Còn chỗ {when} lúc {time}',
  '{when} at {time}': '{when} lúc {time}',
  'Book now': 'Đặt lịch ngay',
  'Next opening {when}': 'Còn chỗ {when}',
  'Open until {time}': 'Mở cửa đến {time}',
  // ---- the salon card (option B) ----------------------------------------
  'Open · until {time}': 'Đang mở · đến {time}',
  'Opens today {from} – {to}': 'Hôm nay mở {from} – {to}',
  'Closed now': 'Đã đóng cửa',
  'Opens tomorrow at {time}': 'Mở lại lúc {time} ngày mai',
  'Opens {day} at {time}': 'Mở lại lúc {time} {day}',
  'Book online 24/7': 'Đặt online 24/7',
  'Closed today': 'Hôm nay nghỉ',
  'Call': 'Gọi',
  'Directions': 'Chỉ đường',
  'Share': 'Chia sẻ',
  'Link copied': 'Đã chép link',
  'Open today {from} – {to}': 'Hôm nay mở cửa {from} – {to}',
  'Closed today — pick another date below': 'Hôm nay nghỉ — chọn ngày khác bên dưới',
  'Pick a service — we’ll show you every free time.': 'Chọn dịch vụ — tiệm sẽ hiện toàn bộ giờ còn trống.',
  'Book online · confirmed in seconds': 'Đặt online · xác nhận trong vài giây',
  'Pick your service, tech and time': 'Chọn dịch vụ, thợ và giờ',
  'Instant confirmation by text': 'Xác nhận ngay bằng tin nhắn',
  'Pay online or at the shop': 'Trả online hoặc trả tại tiệm',

  // ---- step headings -----------------------------------------------------
  'Choose your nail tech': 'Chọn thợ làm cho bạn',
  'Select time': 'Chọn giờ',
  'Confirm booking': 'Xác nhận đặt lịch',
  'Tap ＋ to add a service. You can pick more than one.': 'Bấm ＋ để thêm dịch vụ. Có thể chọn nhiều dịch vụ.',
  'Go with the person you know, or let us give you the first one free.': 'Chọn thợ quen của bạn, hoặc để tiệm sắp xếp.',

  // ---- discounts ---------------------------------------------------------
  // Percentages and the shop's own wording stay as the salon typed them; only
  // the sentence around them is translated.
  'Save on select days!': 'Ưu đãi theo ngày!',
  'everything': 'tất cả dịch vụ',
  'select services': 'một số dịch vụ',
  '{day}: −{percent}% off {what}': '{day}: giảm {percent}% {what}',
  '{when}: −{percent}% off {what}': '{when}: giảm {percent}% {what}',
  'Visit rewards': 'Ưu đãi khách quen',
  'Live or work nearby? Join as a neighbor when you book': 'Bạn ở gần tiệm? Đăng ký thành viên khu vực khi đặt lịch',
  'Live or work nearby?': 'Bạn sống hoặc làm việc gần tiệm?',
  'Yes, count me as a neighbor': 'Đúng, cho tôi vào hạng khách khu vực',
  'Your ZIP or postal code (optional)': 'Mã bưu chính (không bắt buộc)',
  'You are our neighbor. We remember it from this booking on.': 'Bạn là thành viên khu vực của tiệm. Hệ thống ghi nhớ từ lần đặt này.',
  'This code is outside our neighborhood. You can still book as usual.': 'Mã này ngoài khu vực quanh tiệm. Bạn vẫn đặt lịch bình thường.',
  'One broken nail fixed free within {n} days of your visit': 'Gãy một móng trong {n} ngày sau khi làm, tiệm sửa miễn phí',
  '{gift} with {what}': 'Tặng {gift} khi làm {what}',
  '{gift} with your visit': 'Tặng {gift} khi đến tiệm',
  'Your booking comes with: {gift}. Nothing to enter.': 'Lịch hẹn này được tặng: {gift}. Bạn không cần nhập gì.',
  'until {date}': 'đến {date}',
  'from {date}': 'từ {date}',
  'on {day}': 'vào {day}',
  'group deal': 'ưu đãi nhóm',
  'Bring your friends and save!': 'Rủ bạn bè cùng đi để được giảm giá!',
  '{n} visit: {percent}% off': 'Lần {n}: giảm {percent}%',
  '{size}+ people: {percent}% off': 'Từ {size} người: giảm {percent}%',
  '(applied automatically)': '(tự động áp dụng)',

  // ---- waitlist ----------------------------------------------------------
  'Your name': 'Họ tên của bạn',
  'Email (optional)': 'Email (không bắt buộc)',
  'Phone (or email)': 'Số điện thoại (hoặc email)',
  'Joining…': 'Đang gửi…',
  'Join waitlist': 'Vào danh sách chờ',

  // ---- calendar words ----------------------------------------------------
  'Sun': 'CN', 'Mon': 'T2', 'Tue': 'T3', 'Wed': 'T4', 'Thu': 'T5', 'Fri': 'T6', 'Sat': 'T7',
  'January': 'Tháng 1', 'February': 'Tháng 2', 'March': 'Tháng 3', 'April': 'Tháng 4',
  'May': 'Tháng 5', 'June': 'Tháng 6', 'July': 'Tháng 7', 'August': 'Tháng 8',
  'September': 'Tháng 9', 'October': 'Tháng 10', 'November': 'Tháng 11', 'December': 'Tháng 12',
  'Morning': 'Buổi sáng',
  'Afternoon': 'Buổi chiều',
  'Evening': 'Buổi tối',
  'Month': 'Tháng',
  'Day': 'Ngày',
  'Year': 'Năm',
  'Birth month': 'Tháng sinh',
  'Birth day': 'Ngày sinh',
  'Birth year': 'Năm sinh',
  '🎂 Birthday (optional)': '🎂 Sinh nhật (không bắt buộc)',

  // ---- loading and failure ----------------------------------------------
  'This booking page was not found.': 'Không tìm thấy trang đặt lịch này.',
  'Could not load the salon.': 'Không tải được thông tin tiệm.',
  'Could not reach the booking service. Please try again later.': 'Không kết nối được hệ thống đặt lịch. Vui lòng thử lại sau.',
  'Network error. Please try again.': 'Lỗi kết nối. Vui lòng thử lại.',
  'Your earlier visits WERE booked.': 'Các lượt đặt trước đó ĐÃ được ghi nhận.',
  'Please try again.': 'Vui lòng thử lại.',
  'Could not join': 'Không đăng ký được',

  // ---- top bar and steps -------------------------------------------------
  'BOOKING ONLINE': 'ĐẶT LỊCH ONLINE',
  'Select Professional': 'Chọn thợ',
  'Select Time': 'Chọn giờ',
  'Confirm Booking': 'Xác nhận đặt lịch',
  'Any nail tech': 'Thợ nào cũng được',
  'Any tech': 'Thợ bất kỳ',
  'Any available': 'Thợ đang trống',
  'Get the app': 'Tải ứng dụng',
  'My account': 'Tài khoản của tôi',
  'Account': 'Tài khoản',
  'Clients who book {a} often add': 'Khách đặt {a} thường làm thêm',
  'Goes well with your choice': 'Làm thêm cho trọn bộ',
  'Upgrade {a} to': 'Nâng cấp {a} lên',
  'Add to your {a}': 'Thêm cho {a}',
  'Upgrade': 'Nâng cấp',
  'No thanks': 'Không, cảm ơn',
  'Popular add-on at this salon': 'Khách của tiệm hay làm thêm',
  'Signed in as {name}': 'Đang đặt bằng tài khoản {name}',
  'Not you?': 'Không phải bạn?',
  'For me': 'Đặt cho tôi',
  'For a friend': 'Đặt cho bạn',
  "Enter your friend's name and phone. If it is their first visit, you get {you} points when they come in.": 'Nhập tên và số điện thoại của bạn mình. Nếu đây là lần đầu bạn ấy đến tiệm, bạn được {you} điểm khi bạn ấy đến làm.',
  "Enter your friend's name and phone.": 'Nhập tên và số điện thoại của bạn mình.',
  'This visit is saved to your account and earns your points.': 'Lịch này được lưu vào tài khoản của bạn và được tích điểm.',
  'Book for Me': 'Đặt cho tôi',
  'Booking received': 'Đã nhận lịch hẹn',
  'Book for {n}': 'Đặt cho {n} người',
  'Book {n} visits': 'Đặt {n} lượt',
  'Each visit has its own confirmation and its own cancel link, so you can change one without touching the others.': 'Mỗi lượt hẹn có xác nhận và link huỷ riêng, nên bạn đổi một lượt mà không ảnh hưởng các lượt còn lại.',
  'Deposit due today: ': 'Đặt cọc hôm nay: ',
  'Your time is held for {minutes} minutes while you pay the deposit. If it is not paid by then, the booking is cancelled and the time released.': 'Giờ của bạn được giữ {minutes} phút để trả cọc. Quá thời gian mà chưa trả, lịch sẽ tự huỷ và giờ đó được nhả cho khách khác.',
  'Share this booking page': 'Chia sẻ trang đặt lịch này',
  'Call the salon': 'Gọi cho tiệm',
  'Copy number': 'Chép số',
  'Copied': 'Đã chép',
  'Call with app': 'Gọi bằng ứng dụng',
  'Text it': 'Gửi tin nhắn',
  'Email it': 'Gửi email',
  'Link': 'Đường link',
  'Cancel at least {hours} hours before and the deposit goes back to your card. Later, or if you don’t come, the deposit is not refunded.': 'Huỷ trước giờ hẹn ít nhất {hours} tiếng thì tiền cọc được hoàn về thẻ. Huỷ sau mốc đó hoặc không đến thì không hoàn cọc.',
  'Cancel any time before your appointment and the deposit goes back to your card. If you don’t come, it is not refunded.': 'Huỷ bất cứ lúc nào trước giờ hẹn thì tiền cọc được hoàn về thẻ. Không đến thì không hoàn cọc.',
  'Paid online by card — includes {percent}% card fee ({amount}). Pay at the salon in cash to avoid it.': 'Trả online bằng thẻ — đã gồm {percent}% phí thẻ ({amount}). Trả tiền mặt tại tiệm thì không mất phí này.',
  'We’ll text you confirmations & reminders for this appointment from {salon}. Up to ~6 msgs/month. Msg & data rates may apply. Reply STOP to opt out, HELP for help.': 'Tiệm {salon} sẽ nhắn tin xác nhận và nhắc lịch cho lần hẹn này, khoảng 6 tin mỗi tháng. Có thể phát sinh cước tin nhắn. Nhắn STOP để ngừng nhận, HELP để được hỗ trợ.',
  '{n} bookings received': 'Đã nhận {n} lịch hẹn',
  'Booking {n} visits · total': 'Đặt {n} lượt · tổng',
  'paid at the salon': 'trả tại tiệm',
  'Paid online ✓': 'Đã trả online ✓',
  'Powered by': 'Vận hành bởi',

  // ---- cart and services list -------------------------------------------
  'Remove': 'Bỏ',
  'Remove visit': 'Bỏ lượt hẹn này',
  'Close': 'Đóng',
  'This visit': 'Lượt này',
  'Your services': 'Dịch vụ của bạn',
  'No service yet': 'Chưa chọn dịch vụ',
  'Other services': 'Dịch vụ khác',
  'POPULAR': 'ĐƯỢC CHỌN NHIỀU',
  // A service with no price: the tech quotes at the salon (never "$0.00").
  'Price at salon': 'Giá tại tiệm',
  '{name} set the level:': '{name} đã chọn mức:',
  'Level set by the salon:': 'Tiệm đã chọn mức:',
  '{name} will look at it and let you know the price': '{name} sẽ xem mẫu và báo giá cho bạn',
  'Your tech will look at it and let you know the price': 'Thợ sẽ xem mẫu và báo giá cho bạn',
  'depending on the design. Your tech looks at your photo and tells you the price before your visit.': 'tuỳ mẫu. Thợ xem ảnh của bạn và báo giá trước ngày hẹn.',
  'Design fee': 'Phí làm theo mẫu',
  'Sale': 'Đang giảm giá',
  'Booking {n} visits': 'Đặt {n} lần hẹn',
  'Price varies': 'Giá tuỳ mẫu',
  'Free': 'Miễn phí',
  'salon price': 'giá tại tiệm',
  '+ {n} service priced at the salon': '+ {n} dịch vụ báo giá tại tiệm',
  '+ {n} services priced at the salon': '+ {n} dịch vụ báo giá tại tiệm',
  'Select': 'Chọn',
  '💵 Cash price · 💳 Card price (+{percent}%)': '💵 Giá tiền mặt · 💳 Giá thẻ (+{percent}%)',
  'Scan to keep booking': 'Quét mã để đặt tiếp',
  'on your phone': 'trên điện thoại',
  '＋ Add another visit (different day or time)': '＋ Thêm một lượt hẹn khác (ngày hoặc giờ khác)',
  'total for {label}': 'tổng cho {label}',
  '{n} service': '{n} dịch vụ',
  '{n} services': '{n} dịch vụ',
  'Doesn’t offer {what}': 'Không nhận {what}',
  'this service': 'dịch vụ này',
  'Works {hint}': 'Làm {hint}',

  // ---- confirm step ------------------------------------------------------
  'Review your details and complete your appointment.': 'Xem lại thông tin và hoàn tất lịch hẹn.',
  'APPOINTMENT': 'LỊCH HẸN',
  'SERVICES': 'DỊCH VỤ',
  'YOUR DETAILS': 'THÔNG TIN CỦA BẠN',
  'PAYMENT': 'THANH TOÁN',
  'Location': 'Địa điểm',
  'Date': 'Ngày',
  'Technician': 'Thợ',
  // rt355: who picked the technician, said the same way on the page, in the text and the email.
  'Your choice': 'Bạn đã chọn',
  'Assigned by the salon': 'Tiệm xếp cho bạn',
  'Changed by the salon': 'Tiệm đổi thợ',
  'The salon is assigning a technician': 'Tiệm đang xếp thợ',
  'Any available — the salon picks for you': 'Thợ nào cũng được — tiệm xếp cho bạn',
  'e.g. (201) 555-0123': 'VD: 090 123 4567',
  'We’ll email your receipt 💌': 'Hoá đơn sẽ được gửi qua email 💌',
  'Enter your first name and phone number to confirm. Email is optional.': 'Nhập tên và số điện thoại để xác nhận. Email không bắt buộc.',
  'Pay online now': 'Trả online ngay',
  'Secure card payment. Your spot is held instantly.': 'Thanh toán thẻ an toàn. Chỗ của bạn được giữ ngay.',
  'Cash or card when you arrive.': 'Trả tiền mặt hoặc thẻ khi bạn đến tiệm.',
  'Pay deposit now · {amount}': 'Đặt cọc ngay · {amount}',
  '{n} min': '{n} phút',
  ' · we block the extra time so you are never rushed': ' · tiệm giữ thêm thời gian để bạn không bị vội',
  'Would you like {name}?': 'Bạn có muốn thêm {name} không?',
  'Yes, please': 'Có',
  'No, thanks': 'Không, cảm ơn',
  'A quick question': 'Một câu hỏi nhỏ',
  'Add-ons for {name}': 'Thêm cho {name}',

  // ---- text-message consent ---------------------------------------------
  // STOP and HELP stay in English: they are the literal keywords a phone
  // network listens for, not words to be read.
  '📱 Appointment text updates': '📱 Tin nhắn về lịch hẹn',
  'Also send me special offers & promotions by text': 'Gửi thêm cho tôi khuyến mãi qua tin nhắn',
  '(optional)': '(không bắt buộc)',
  'the salon': 'tiệm',

  // ---- waitlist ----------------------------------------------------------
  'Please enter your name.': 'Vui lòng nhập họ tên.',
  'Please enter a valid phone or email so we can reach you.': 'Vui lòng nhập số điện thoại hoặc email hợp lệ để tiệm liên hệ.',
  'Can’t find a time? Join the waitlist →': 'Không có giờ phù hợp? Vào danh sách chờ →',
  '✓ You’re on the waitlist! We’ll reach out if a spot opens up.': '✓ Bạn đã vào danh sách chờ! Có chỗ trống tiệm sẽ báo ngay.',

  // ---- restaurant table reservation -------------------------------------
  // The occasion and seating names double as VALUES sent to the kitchen, so
  // they are translated for the eye only and travel in English.
  'Reserve a table': 'Đặt bàn',
  'Tmrw': 'Mai',
  'Closed on {day}. Please pick another date.': 'Đóng cửa vào {day}. Vui lòng chọn ngày khác.',
  'No tables for {n} guests on this date. Try another time or date.': 'Hết bàn cho {n} khách vào ngày này. Vui lòng thử giờ hoặc ngày khác.',
  'A {deposit} may apply to hold your table.': 'Có thể cần {deposit} để giữ bàn.',
  ' A {deposit} may be applied to hold your table.': ' Có thể cần {deposit} để giữ bàn.',
  'You can cancel or modify up to 2 hours in advance.': 'Bạn có thể huỷ hoặc đổi bàn trước 2 giờ.',
  'I agree to the cancellation policy and terms.': 'Tôi đồng ý với chính sách huỷ bàn và điều khoản.',
  'Menu': 'Thực đơn',
  '{n} dishes': '{n} món',
  'Reserve online': 'Đặt bàn online',
  'Reserve': 'Đặt bàn',
  'Your details': 'Thông tin của bạn',
  'Review & confirm': 'Xem lại & xác nhận',
  'Confirm reservation': 'Xác nhận đặt bàn',
  'Confirm Reservation': 'Xác nhận đặt bàn',
  'Reserving…': 'Đang đặt…',
  'Select a time': 'Chọn giờ',
  'Choose your party size, then a date and time that suits you.': 'Chọn số khách, rồi chọn ngày giờ phù hợp với bạn.',
  'Tell us who the table is for — and anything that makes the night special.': 'Cho tiệm biết bàn này dành cho ai — và điều gì làm buổi tối này đặc biệt.',
  'One last look before we hold your table.': 'Xem lại lần cuối trước khi nhà hàng giữ bàn cho bạn.',
  'Choose your table': 'Chọn bàn của bạn',
  'Pick a party size, date and time to hold your table.': 'Chọn số khách, ngày và giờ để giữ bàn.',
  'Party size': 'Số khách',
  '{n} guest': '{n} khách',
  '{n} guests': '{n} khách',
  'Select date': 'Chọn ngày',
  'Finding available times…': 'Đang tìm giờ còn trống…',
  'Few left': 'Sắp hết chỗ',
  'Table ready to hold': 'Còn bàn để giữ',
  'Pick a time': 'Chọn giờ',
  'Lunch': 'Bữa trưa',
  'Dinner': 'Bữa tối',
  'Seating preference': 'Vị trí ngồi mong muốn',
  'Seating': 'Vị trí ngồi',
  'No Preference': 'Sao cũng được',
  'Contact details': 'Thông tin liên hệ',
  'Contact': 'Liên hệ',
  'Special occasion': 'Dịp đặc biệt',
  'Occasion': 'Dịp',
  'Additional requests': 'Yêu cầu thêm',
  'Requests': 'Yêu cầu',
  'Full name *': 'Họ và tên *',
  'Phone number *': 'Số điện thoại *',
  'Add a note for the restaurant (optional)': 'Ghi chú thêm cho nhà hàng (không bắt buộc)',
  'Restaurant': 'Nhà hàng',
  'Cancellation policy': 'Chính sách huỷ bàn',
  'Your table is held for 15 minutes.': 'Bàn được giữ trong 15 phút.',
  'Please arrive on time — call the restaurant if you’re running late.': 'Vui lòng đến đúng giờ — nếu trễ, hãy gọi cho nhà hàng.',
  'Your table is reserved': 'Đã giữ bàn cho bạn',
  'Make another reservation': 'Đặt bàn lần nữa',
  'A confirmation text is on its way{name}.': 'Tin nhắn xác nhận đang được gửi tới bạn{name}.',
  'View menu': 'Xem thực đơn',
  'Menu coming soon.': 'Thực đơn sẽ có sớm.',
  'Loading…': 'Đang tải…',
  'Vegan': 'Món chay',
  'Veg': 'Chay',
  'GF': 'Không gluten',
  'Spicy': 'Món cay',
  'Other': 'Khác',
  'Reserve any time — 24/7 online, even when we’re closed.': 'Đặt bàn bất cứ lúc nào — online 24/7, kể cả khi nhà hàng đã đóng cửa.',
  'Instant confirmation by text the moment your table is held.': 'Có tin nhắn xác nhận ngay khi bàn được giữ.',
  'Your table is held for 15 minutes after your time.': 'Bàn được giữ thêm 15 phút sau giờ hẹn.',
  'Browse the menu before you arrive.': 'Xem thực đơn trước khi đến.',
  'No booking fees': 'Không mất phí đặt bàn',
  'Secure & private': 'An toàn & riêng tư',
  'Top-rated': 'Được đánh giá cao',
  'Please select a time.': 'Vui lòng chọn giờ.',
  'Please enter your name and phone.': 'Vui lòng nhập họ tên và số điện thoại.',
  'Online reservations are not available yet.': 'Nhà hàng chưa mở đặt bàn online.',
  'Reservation failed ({code})': 'Đặt bàn không thành công ({code})',
  '{percent}% deposit': 'Đặt cọc {percent}%',
  '{amount} deposit': 'Đặt cọc {amount}',
  'Pre-order': 'Gọi món trước',
  'Service address (optional)': 'Địa chỉ làm dịch vụ (tuỳ chọn)',
  'Street, city': 'Số nhà, đường, quận/huyện',
  'Tap + to order dishes ahead — optional, paid at the table.': 'Bấm + để gọi món trước — không bắt buộc, thanh toán tại bàn.',
  '{n} dishes ordered': 'Đã chọn {n} món',
  'Done': 'Xong',
  'Add': 'Thêm',
  'Please complete the {deposit} in the payment window.': 'Vui lòng hoàn tất {deposit} trong cửa sổ thanh toán.',
  'Deposit paid — your table is held.': 'Đã đặt cọc — bàn của bạn đã được giữ.',
  'The deposit was not completed. The restaurant may contact you to hold the table.': 'Chưa hoàn tất đặt cọc. Nhà hàng có thể liên hệ để giữ bàn cho bạn.',
  'Anniversary': 'Kỷ niệm',
  'Date Night': 'Hẹn hò',
  'Business': 'Tiếp khách',
  'None': 'Không có',
  'High chair': 'Ghế em bé',
  'Booth': 'Bàn có vách',
  'Quiet area': 'Khu yên tĩnh',
  'Near window': 'Gần cửa sổ',
  'Wheelchair access': 'Lối đi xe lăn',

  // ---- footer ------------------------------------------------------------
  'Privacy': 'Chính sách bảo mật',
  'Messaging Terms': 'Điều khoản nhắn tin',
  // deposit card + payment screen
  'Holding your time…': 'Đang giữ giờ cho bạn…',
  'Continue to payment · {amount}': 'Tiếp tục thanh toán · {amount}',
  'The card was declined. Nothing was charged — try again or use another card.': 'Thẻ bị từ chối. Chưa bị trừ tiền — thử lại hoặc dùng thẻ khác.',
  'The payment window was closed before paying.': 'Cửa sổ thanh toán đã đóng trước khi thanh toán.',
  'Your held time was released': 'Giờ giữ chỗ đã hết',
  'The payment didn’t go through': 'Thanh toán chưa thành công',
  'Checking your payment…': 'Đang kiểm tra thanh toán…',
  'Complete the payment in the secure window': 'Hoàn tất thanh toán trong cửa sổ bảo mật',
  'The deposit was not paid in time, so the booking was cancelled and nothing was charged. Pick a time again to book.': 'Chưa đặt cọc kịp nên lịch đã huỷ, bạn không bị trừ tiền. Hãy chọn lại giờ để đặt.',
  'Enter your card in the payment window. Your booking is confirmed the moment the payment goes through.': 'Nhập thẻ trong cửa sổ thanh toán. Lịch được xác nhận ngay khi thanh toán thành công.',
  'Your time is held for you': 'Giờ của bạn đang được giữ',
  'Pay within {m} min {s} s or the time is released.': 'Thanh toán trong {m} phút {s} giây, nếu không giờ sẽ được nhả.',
  'Deposit due today': 'Tiền cọc hôm nay',
  'Due now': 'Cần trả ngay',
  'Pick a time again': 'Chọn lại giờ',
  'Choose how to pay': 'Chọn cách thanh toán',
  'Pay {amount} with PayPal or card': 'Trả {amount} bằng PayPal hoặc thẻ',
  'Pay with Venmo, PayPal or a card. Your booking is confirmed the moment the payment goes through.': 'Trả bằng Venmo, PayPal hoặc thẻ. Lịch được xác nhận ngay khi thanh toán xong.',
  'Pay with PayPal or a card. Your booking is confirmed the moment the payment goes through.': 'Trả bằng PayPal hoặc thẻ. Lịch được xác nhận ngay khi thanh toán xong.',
  'Venmo could not be opened. Try again, or pay with PayPal or a card.': 'Không mở được Venmo. Thử lại, hoặc trả bằng PayPal hay thẻ.',
  'Try again · {amount}': 'Thử lại · {amount}',
  'Pick a different time': 'Chọn giờ khác',
  'Card payment is secure — we never see your card number.': 'Thanh toán thẻ bảo mật — chúng tôi không bao giờ thấy số thẻ của bạn.',
  'You’re booked, {name}!': 'Đặt lịch thành công, {name}!',
  'You’re booked!': 'Đặt lịch thành công!',
  'Payment received. A confirmation is on its way.': 'Đã nhận thanh toán. Xác nhận đang được gửi tới bạn.',
  'A confirmation is on its way.': 'Xác nhận đang được gửi tới bạn.',
  'Service': 'Dịch vụ',
  'When': 'Thời gian',
  'Where': 'Địa điểm',
  'Deposit paid': 'Đã đặt cọc',
  'Paid online': 'Đã thanh toán online',
  'Due at the salon': 'Trả tại tiệm',
  'Need to cancel? Do it at least {hours} hours before and the deposit goes back to your card.': 'Cần huỷ? Huỷ trước ít nhất {hours} giờ để được hoàn cọc về thẻ.',
  'Need to cancel? Do it any time before your appointment and the deposit goes back to your card.': 'Cần huỷ? Huỷ bất cứ lúc nào trước giờ hẹn để được hoàn cọc về thẻ.',
  'Deposit': 'Tiền cọc',
  'A deposit secures your time': 'Đặt cọc để giữ giờ của bạn',
  'How would you like to pay?': 'Bạn muốn thanh toán thế nào?',
  'Pay a {percent}% deposit': 'Đặt cọc {percent}%',
  'Pay a deposit': 'Đặt cọc',
  'The rest ({amount}) is paid at the salon after your visit': 'Phần còn lại ({amount}) trả tại tiệm sau khi làm',
  'Pay in full now': 'Trả hết ngay',
  'Nothing left to pay at the salon': 'Không phải trả thêm tại tiệm',
  'Cancel {hours}+ hours before and the full amount goes back to your card. Later, or if you don’t come, it is not refunded.': 'Huỷ trước {hours} giờ trở lên sẽ được hoàn toàn bộ về thẻ. Huỷ muộn hơn hoặc không đến thì không được hoàn.',
  'Cancel {hours}+ hours before and the full amount goes back to your card. Later, or if you don’t come, the deposit part ({amount}) is kept and the rest is refunded.': 'Huỷ trước {hours} giờ trở lên sẽ được hoàn toàn bộ về thẻ. Huỷ muộn hơn hoặc không đến thì tiệm giữ phần cọc ({amount}) và hoàn phần còn lại.',
  'Cancel any time before your appointment and the full amount goes back to your card. If you don’t come, it is not refunded.': 'Huỷ bất cứ lúc nào trước giờ hẹn sẽ được hoàn toàn bộ về thẻ. Không đến thì không được hoàn.',
  'Cancel any time before your appointment and the full amount goes back to your card. If you don’t come, the deposit part ({amount}) is kept and the rest is refunded.': 'Huỷ bất cứ lúc nào trước giờ hẹn sẽ được hoàn toàn bộ về thẻ. Không đến thì tiệm giữ phần cọc ({amount}) và hoàn phần còn lại.',
  'Required by the salon for online bookings': 'Tiệm yêu cầu khi đặt lịch online',
  'Due today': 'Trả hôm nay',
  'Deposit · {percent}% of {total}': 'Cọc · {percent}% của {total}',
  'Card fee · {percent}%': 'Phí thẻ · {percent}%',
  'Pay at the salon after your visit': 'Trả tại tiệm sau khi làm',
  'Cancel {hours}+ hours before and the deposit goes back to your card. Later, or if you don’t come, it is not refunded.': 'Huỷ trước {hours} giờ trở lên sẽ được hoàn cọc về thẻ. Huỷ muộn hơn hoặc không đến thì không hoàn cọc.',
  'We hold this time for {minutes} minutes while you pay.': 'Giờ này được giữ {minutes} phút trong lúc bạn thanh toán.',
  // rt469 — design photos
  'Design sent to {name} ✓': 'Đã gửi mẫu cho {name} ✓',
  'Design sent ✓': 'Đã gửi mẫu ✓',
  'Photo sent': 'Đã gửi ảnh',
  'Edit': 'Sửa',
  'Estimated total': 'Tạm tính',
  'Have a design in mind?': 'Có mẫu muốn làm?',
  'Send a photo so {name} can get ready · optional': 'Gửi ảnh để {name} chuẩn bị · không bắt buộc',
  'Send a photo so your tech can get ready · optional': 'Gửi ảnh để thợ chuẩn bị · không bắt buộc',
  'Send': 'Gửi',
  'Design:': 'Phí vẽ:',
  'by level. Your tech charges within the range you see — no surprises.': 'tuỳ mức. Thợ tính trong khoảng bạn thấy, không phát sinh bất ngờ.',
  'Could not upload the photo.': 'Không tải được ảnh.',
  'Could not send. Please try again.': 'Chưa gửi được, vui lòng thử lại.',
  'Design photo': 'Ảnh mẫu',
  'For {name} · up to {n} photos': 'Cho {name} · tối đa {n} ảnh',
  'Up to {n} photos': 'Tối đa {n} ảnh',
  'Uploading…': 'Đang tải…',
  'How detailed is it?': 'Mẫu cầu kỳ cỡ nào?',
  'Not sure': 'Không chắc',
  'Your tech picks the level from the photo': 'Thợ xem ảnh rồi chọn mức',
  'Note for your tech (shape, length, colour…)': 'Ghi chú cho thợ (dáng, độ dài, màu…)',
  'Sending…': 'Đang gửi…',
  'Send to salon': 'Gửi cho tiệm',
  'Your tech charges within this range. Only above it would they ask you first.': 'Thợ tính trong khoảng này. Chỉ khi vượt mức cao nhất thợ mới hỏi bạn trước.',
  // rt472 — design hint before booking
  'Have your own design?': 'Có mẫu riêng?',
  'We work from your photo. Send it to your tech right after booking': 'Tiệm làm theo mẫu của bạn. Đặt lịch xong gửi ảnh cho thợ',
  'design': 'phí vẽ',
  'by level': 'tuỳ mức',
  'Have a design?': 'Có mẫu?',
  'Send the photo right after booking': 'Gửi ảnh ngay sau khi đặt',
  'Next:': 'Tiếp theo:',
  'send your design photo · optional': 'gửi ảnh mẫu · không bắt buộc',
};

const TABLES: Record<BookLang, Record<string, string>> = { en: {}, vi: VI };

/**
 * The page renders exactly one salon, so the language is a property of the page
 * rather than of any component inside it. Keeping it at module level lets the
 * small presentational helpers defined outside the page component translate too,
 * without threading a translator through every signature.
 */
let currentLang: BookLang = 'en';

export function setBookLang(lang: BookLang): void {
  currentLang = lang;
}

/** The page's language, for helpers that carry their own vi/en text (lib/cart-art.ts). */
export function bookLang(): BookLang {
  return currentLang;
}

/**
 * The salon's line of business, for the same reason: one salon per page. A
 * dental clinic's patients read "Choose your dentist", not "Choose your nail
 * tech"; the salon's own name is kept as written. NAIL changes nothing.
 */
let currentIndustry: IndustryKey = 'NAIL';
let currentNames: string[] = [];

export function setBookIndustry(industry: unknown, salonName?: string | null): void {
  currentIndustry = isIndustryKey(String(industry ?? '').toUpperCase()) ? (String(industry).toUpperCase() as IndustryKey) : 'NAIL';
  currentNames = salonName ? [salonName] : [];
}

/** Translate a customer-facing string; unknown keys fall back to the English. */
export function bt(s: string): string {
  const out = (TABLES[currentLang] ?? {})[s] ?? s;
  return currentIndustry === 'NAIL' ? out : industryText(out, currentIndustry, currentNames);
}

/** Translate and fill placeholders: btf('Open until {time}', { time }). */
export function btf(s: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce(
    (out, [k, v]) => out.split(`{${k}}`).join(String(v)),
    bt(s),
  );
}

/**
 * Locale for dates, times and numbers on the customer page.
 *
 * Deliberately NOT uiLocale(): that reads the language the STAFF picked, which
 * a customer has never set, so every visitor to a Vietnamese shop was being
 * handed American date order and an AM/PM clock. This follows the same salon
 * country the wording does, so the whole page agrees with itself.
 */
export function bookLocale(): string {
  return currentLang === 'vi' ? 'vi-VN' : 'en-US';
}
