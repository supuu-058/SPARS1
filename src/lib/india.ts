export const INDIA_LOCATIONS: string[] = [
  'Bengaluru, Karnataka',
  'Mumbai, Maharashtra',
  'Gurugram, Delhi NCR',
  'Noida, Delhi NCR',
  'New Delhi, Delhi NCR',
  'Hyderabad, Telangana',
  'Pune, Maharashtra',
  'Chennai, Tamil Nadu',
  'Kolkata, West Bengal',
  'Ahmedabad, Gujarat',
  'Jaipur, Rajasthan',
  'Kochi, Kerala',
  'Chandigarh',
  'Indore, Madhya Pradesh',
  'Coimbatore, Tamil Nadu',
  'Thiruvananthapuram, Kerala',
  'Bhubaneswar, Odisha',
  'Nagpur, Maharashtra',
  'Surat, Gujarat',
  'Vadodara, Gujarat',
  'Remote (India)',
];

export const INDIA_FILTER_LOCATIONS: Array<{ label: string; value: string }> = [
  { label: 'All India Locations', value: '' },
  { label: 'Remote (India)', value: 'Remote (India)' },
  { label: 'Bengaluru', value: 'Bengaluru' },
  { label: 'Mumbai', value: 'Mumbai' },
  { label: 'Delhi NCR (Gurugram / Noida / Delhi)', value: 'Delhi NCR' },
  { label: 'Hyderabad', value: 'Hyderabad' },
  { label: 'Pune', value: 'Pune' },
  { label: 'Chennai', value: 'Chennai' },
  { label: 'Kolkata', value: 'Kolkata' },
  { label: 'Ahmedabad', value: 'Ahmedabad' },
  { label: 'Kochi', value: 'Kochi' },
  { label: 'Jaipur', value: 'Jaipur' },
  { label: 'Chandigarh', value: 'Chandigarh' },
];

export const INR_SALARY_FILTER_OPTIONS: Array<{ label: string; value: string }> = [
  { label: 'Any Compensation', value: '' },
  { label: '₹6,00,000+ (6 LPA+)', value: '600000' },
  { label: '₹12,00,000+ (12 LPA+)', value: '1200000' },
  { label: '₹20,00,000+ (20 LPA+)', value: '2000000' },
  { label: '₹30,00,000+ (30 LPA+)', value: '3000000' },
  { label: '₹45,00,000+ (45 LPA+)', value: '4500000' },
];

export function formatInrLpaHint(amountStr: string): string {
  const n = Number(amountStr);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 100000) {
    const lpa = n / 100000;
    const formattedLpa = Number.isInteger(lpa) ? String(lpa) : lpa.toFixed(2).replace(/\.?0+$/, '');
    return `${new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(n)} (₹${formattedLpa} LPA)`;
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(n);
}

export function matchesIndiaLocationFilter(jobLocation: string, filterValue: string): boolean {
  const loc = (jobLocation || '').trim().toLowerCase();
  const q = (filterValue || '').trim().toLowerCase();
  if (!q) return true;

  if (q === 'delhi ncr' || q === 'ncr') {
    return ['delhi', 'ncr', 'gurugram', 'gurgaon', 'noida', 'faridabad', 'ghaziabad'].some((t) =>
      loc.includes(t)
    );
  }
  if (q === 'bengaluru' || q === 'bangalore') {
    return loc.includes('bengaluru') || loc.includes('bangalore');
  }
  if (q === 'mumbai') {
    return loc.includes('mumbai') || loc.includes('thane');
  }
  if (q === 'remote (india)' || q === 'remote') {
    return loc.includes('remote');
  }
  return loc.includes(q);
}
