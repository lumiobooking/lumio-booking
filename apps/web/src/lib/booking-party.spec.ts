import { partyIndex, partyRole, partyTag, staffPickCustomer, staffPickDesk, staffPickView } from './booking-party';

describe('rt355 party on the calendar', () => {
  const all = [
    { id: 'b', groupId: 'g', createdAt: '2026-12-08T02:12:01Z', startTime: '2026-12-08T03:30:00Z', customer: { firstName: 'Thu' } },
    { id: 'a', groupId: 'g', createdAt: '2026-12-08T02:12:00Z', startTime: '2026-12-08T03:30:00Z', customer: { firstName: 'Ngọc Anh' } },
    { id: 'c', groupId: 'g', createdAt: '2026-12-08T02:12:02Z', startTime: '2026-12-08T03:30:00Z', customer: { firstName: 'Hà' } },
    { id: 'x', groupId: 'g', createdAt: '2026-12-08T02:12:03Z', startTime: '2026-12-08T03:30:00Z', status: 'CANCELLED', customer: { firstName: 'Bỏ' } },
    { id: 'solo', groupId: 'h', createdAt: '2026-12-08T01:00:00Z', startTime: '2026-12-08T04:00:00Z', customer: { firstName: 'Linh' } },
  ];
  const idx = partyIndex(all);
  it('the first one booked is the booker; cancelled ones and lone bookings are not counted', () => {
    expect(idx.get('a')).toMatchObject({ pos: 1, size: 3, lead: true, leadName: 'Ngọc Anh' });
    expect(idx.get('b')).toMatchObject({ pos: 2, size: 3, lead: false });
    expect(idx.has('x')).toBe(false);
    expect(idx.has('solo')).toBe(false);
    expect(partyTag(idx.get('c')!, true)).toBe('Nhóm 3/3');
    expect(partyRole(idx.get('a')!, true)).toBe('người đặt');
    expect(partyRole(idx.get('b')!, true)).toBe('đi cùng Ngọc Anh');
  });
  it('who picked the technician, said the same way as the API', () => {
    expect(staffPickView({ staffPick: 'customer', preferredStaffId: 'l', assignedStaff: { id: 'l' } })).toBe('chosen');
    expect(staffPickView({ staffPick: 'shop', assignedStaffId: 'm' })).toBe('shop');
    expect(staffPickView({ staffPick: 'customer', preferredStaffId: 'l', assignedStaffId: 'm' })).toBe('changed');
    expect(staffPickView({ assignedStaffId: null })).toBe('pending');
    expect(staffPickDesk('chosen', true, 'Lan')).toBe('Khách chọn Lan');
    expect(staffPickDesk('shop', true, 'Mai')).toBe('Tiệm xếp Mai');
    expect(staffPickDesk('changed', true, 'Mai', 'Lan')).toBe('Khách muốn Lan · đang Mai');
    expect(staffPickCustomer('chosen', true)).toBe('Bạn đã chọn');
  });
});
