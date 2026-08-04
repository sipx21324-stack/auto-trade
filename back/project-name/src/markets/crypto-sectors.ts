/**
 * Crypto sector tags — primarily from Toobit futures `categories`.
 * A contract may carry multiple; we pick one primary by priority.
 */

export type CryptoSectorId =
  | 'layer12'
  | 'defi'
  | 'ai'
  | 'meme'
  | 'gamefi'
  | 'infra'
  | 'pow'
  | 'storage'
  | 'metaverse'
  | 'nft'
  | 'payments'
  | 'new'
  | 'other';

export const CRYPTO_SECTOR_META: Array<{
  id: CryptoSectorId;
  /** Exchange category string(s) */
  exchangeLabels: string[];
  label: string;
  labelFa: string;
}> = [
  {
    id: 'layer12',
    exchangeLabels: ['Layer 1/2'],
    label: 'Layer 1/2',
    labelFa: 'لایه ۱/۲',
  },
  {
    id: 'defi',
    exchangeLabels: ['DeFi'],
    label: 'DeFi',
    labelFa: 'دیفای',
  },
  {
    id: 'ai',
    exchangeLabels: ['AI'],
    label: 'AI',
    labelFa: 'هوش مصنوعی',
  },
  {
    id: 'meme',
    exchangeLabels: ['MEME'],
    label: 'Meme',
    labelFa: 'میم',
  },
  {
    id: 'gamefi',
    exchangeLabels: ['GameFi'],
    label: 'GameFi',
    labelFa: 'گیم‌فای',
  },
  {
    id: 'infra',
    exchangeLabels: ['Infrastructure'],
    label: 'Infrastructure',
    labelFa: 'زیرساخت',
  },
  {
    id: 'pow',
    exchangeLabels: ['PoW'],
    label: 'PoW',
    labelFa: 'اثبات کار',
  },
  {
    id: 'storage',
    exchangeLabels: ['Storage'],
    label: 'Storage',
    labelFa: 'ذخیره‌سازی',
  },
  {
    id: 'metaverse',
    exchangeLabels: ['Metaverse'],
    label: 'Metaverse',
    labelFa: 'متاورس',
  },
  {
    id: 'nft',
    exchangeLabels: ['NFT'],
    label: 'NFT',
    labelFa: 'NFT',
  },
  {
    id: 'payments',
    exchangeLabels: ['Payments'],
    label: 'Payments',
    labelFa: 'پرداخت',
  },
  {
    id: 'new',
    exchangeLabels: ['New'],
    label: 'New',
    labelFa: 'جدید',
  },
  {
    id: 'other',
    exchangeLabels: [],
    label: 'Other',
    labelFa: 'سایر',
  },
];

/** Prefer thematic sectors before the broad "New" bucket. */
const LABEL_PRIORITY = [
  'AI',
  'DeFi',
  'Layer 1/2',
  'MEME',
  'GameFi',
  'Infrastructure',
  'PoW',
  'Storage',
  'Metaverse',
  'NFT',
  'Payments',
  'New',
] as const;

const LABEL_TO_ID = new Map<string, CryptoSectorId>();
for (const meta of CRYPTO_SECTOR_META) {
  for (const lab of meta.exchangeLabels) {
    LABEL_TO_ID.set(lab, meta.id);
  }
}

export function classifyCryptoSector(
  categories: string[] | null | undefined,
): CryptoSectorId {
  const set = new Set((categories ?? []).map((c) => String(c)));
  for (const label of LABEL_PRIORITY) {
    if (set.has(label)) {
      return LABEL_TO_ID.get(label) ?? 'other';
    }
  }
  return 'other';
}
