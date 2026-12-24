export const COMPANY_NAME = 'ソラナギ空調サービス';

export const STAFF = [
  { id: 'sato', name: '佐藤' },
  { id: 'suzuki', name: '鈴木' },
  { id: 'takahashi', name: '高橋' },
] as const;

export const TAX_RATE_PERCENT = 10;

export const LIMITS = {
  customers: 100,
  jobs: 200,
  lines: 20,
  customerName: 60,
  contact: 40,
  phone: 20,
  address: 100,
  note: 200,
  title: 60,
  lineName: 40,
  quantity: 999,
  unitPrice: 9_999_999,
} as const;

export const LIMIT_MESSAGE = `このデモで登録できるのは案件${LIMITS.jobs}件・取引先${LIMITS.customers}件までです`;

export function staffName(staffId: string): string {
  return STAFF.find((staff) => staff.id === staffId)?.name ?? '';
}
