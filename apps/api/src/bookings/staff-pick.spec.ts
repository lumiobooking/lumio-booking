import { readFileSync } from 'fs';
import { join } from 'path';
import { staffPickAtCreate, staffPickView, staffPickWords } from './staff-pick';

describe('rt355 who picked the technician', () => {
  it('at booking time', () => {
    expect(staffPickAtCreate({ source: 'hosted', preferredStaffId: 's1' })).toBe('customer');
    expect(staffPickAtCreate({ source: 'hosted' })).toBe('shop');
    expect(staffPickAtCreate({ source: 'messenger', staffId: 's1' })).toBe('customer');
    expect(staffPickAtCreate({ source: 'admin', staffId: 's1', preferredStaffId: 's1' })).toBe('shop');
    expect(staffPickAtCreate({ source: 'admin', staffId: 's1', staffRequested: true })).toBe('customer');
  });
  it('what to show', () => {
    expect(staffPickView({ staffPick: 'customer', preferredStaffId: 'a', assignedStaffId: 'a' })).toBe('chosen');
    expect(staffPickView({ staffPick: 'customer', preferredStaffId: 'a', assignedStaffId: 'b' })).toBe('changed');
    expect(staffPickView({ staffPick: 'shop', preferredStaffId: null, assignedStaffId: 'b' })).toBe('shop');
    expect(staffPickView({ staffPick: 'shop', assignedStaffId: null })).toBe('pending');
    // history before the column: a customer-channel preference = the customer's pick
    expect(staffPickView({ preferredStaffId: 'a', assignedStaffId: 'a', source: 'hosted' })).toBe('chosen');
    expect(staffPickView({ preferredStaffId: 'a', assignedStaffId: 'a', source: 'admin' })).toBe('shop');
    expect(staffPickWords('chosen', 'vi')).toBe('bạn chọn');
    expect(staffPickWords('shop', 'vi')).toBe('tiệm xếp');
  });
  it('the migration fills history: picks, and one source per party within each salon', () => {
    const sql = readFileSync(join(__dirname, '../../prisma/migrations/20261208030000_staff_pick_group_source/migration.sql'), 'utf8');
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "staffPick"/);
    expect(sql).toMatch(/WHEN "preferredStaffId" IS NOT NULL AND COALESCE\("source", ''\) NOT IN \('admin', 'walkin'\) THEN 'customer'/);
    expect(sql).toMatch(/DISTINCT ON \("tenantId", "groupId"\)/);
    expect(sql).toMatch(/a\."tenantId" = f\."tenantId"\s+AND a\."groupId" = f\."groupId"/);
  });
  it('the booking link tells each guest who does them', () => {
    const src = readFileSync(join(__dirname, '../public/public-salon.controller.ts'), 'utf8');
    expect(src).toContain('staffName: gTech.assignedStaff?.firstName ?? null, staffPick: gTech.staffPick ?? null');
  });
});
