import type { DoctorListing } from '../types.ts';

export const APP_IMAGES = {
  heroCare: '/src/assets/images/hero_medsaathi_care_1798389635259.jpg',
  telemedicine: '/src/assets/images/feature_telemedicine_1798389636966.jpg',
  pharmacy: '/src/assets/images/feature_pharmacy_1798389637806.jpg',
  malePhysician: '/src/assets/images/doctor_male_physician_1798389637289.jpg',
  femaleCardio: '/src/assets/images/doctor_female_cardio_1798389636145.jpg',
  femalePediatric: '/src/assets/images/doctor_female_pediatric_1798389637096.jpg',
} as const;

export function getDoctorPhoto(photoKey: DoctorListing['photoKey']): string | null {
  switch (photoKey) {
    case 'male_physician':
      return APP_IMAGES.malePhysician;
    case 'female_cardio':
      return APP_IMAGES.femaleCardio;
    case 'female_pediatric':
      return APP_IMAGES.femalePediatric;
    default:
      return null;
  }
}

export function getInitials(fullName: string): string {
  const cleaned = fullName.replace(/^Dr\.\s*/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatStatusLabel(status: string): string {
  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}
