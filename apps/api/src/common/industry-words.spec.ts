/** rt429 — what the server writes speaks the salon's trade, not nail words. */
import { industryText } from './industry-words';
import { staffPickWords } from '../bookings/staff-pick';
import { bookingRowValues, fill, fillPct } from '../notifications/email-template';

describe('industry words on the server', () => {
  it('a massage studio: therapist, studio; names, slots and tags untouched', () => {
    expect(industryText('Technician', 'MASSAGE')).toBe('Therapist');
    expect(industryText('TECHNICIAN', 'MASSAGE')).toBe('THERAPIST');
    expect(staffPickWords('shop', 'en', 'MASSAGE')).toBe('assigned by the studio');
    expect(staffPickWords('pending', 'en', 'MASSAGE')).toBe('the studio is assigning a therapist');
    expect(industryText('Technician: %staff_name% at Lumio Salon', 'MASSAGE', ['Lumio Salon'])).toBe('Therapist: %staff_name% at Lumio Salon');
    expect(industryText('<p class="salon">Your technician</p>', 'MASSAGE')).toBe('<p class="salon">Your therapist</p>');
  });
  it('a nail salon reads exactly what it read before', () => {
    expect(staffPickWords('shop', 'en', 'NAIL')).toBe('assigned by the salon');
    expect(staffPickWords('shop', 'en')).toBe('assigned by the salon');
    expect(industryText('Technician', 'NAIL')).toBe('Technician');
    expect(industryText('Technician', undefined)).toBe('Technician');
  });
  it('the confirmation email rows and templates', () => {
    const d = { salon: 'An Sen Massage & Wellness', customer: 'Pamela', service: 'AROMATHERAPY', date: 'Sun', time: '2:00 PM', technician: 'Agnes', total: '$110', duration: '60 min', addons: '', accent: '#000', contact: '' };
    const label = (industry?: string) => bookingRowValues({ ...d, industry }, 'customer', 'en').find(([, v]) => v === 'Agnes')?.[0];
    expect(label('MASSAGE')).toBe('Therapist');
    expect(label('NAIL')).toBe('Technician');
    expect(label(undefined)).toBe('Technician');
    expect(fill('Thanks for booking with {salon} — your technician is ready.', { ...d, industry: 'MASSAGE' })).toBe('Thanks for booking with An Sen Massage & Wellness — your therapist is ready.');
    expect(fillPct('Technician: %staff_name%', { __industry: 'MASSAGE', staff_name: 'Agnes', salon_name: 'An Sen' })).toBe('Therapist: Agnes');
    expect(fillPct('Technician: %staff_name%', { staff_name: 'Agnes' })).toBe('Technician: Agnes');
  });
});
