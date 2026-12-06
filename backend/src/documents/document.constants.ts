export const DOCUMENT_CATEGORIES = [
  'NIC_FRONT',
  'NIC_BACK',
  'PASSPORT',
  'DRIVING_LICENSE',
  'PROOF_OF_ADDRESS',
  'INCOME_PROOF',
  'BANK_STATEMENT',
  'BUSINESS_REGISTRATION',
  'COLLATERAL',
  'GUARANTOR_DOCUMENT',
  'LOAN_AGREEMENT',
  'PHOTO',
  'OTHER',
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const DOCUMENT_ENTITY_TYPES = ['CUSTOMER', 'INQUIRY', 'LOAN_APPLICATION', 'LOAN', 'JOURNAL_ENTRY'] as const;
export type DocumentEntityType = (typeof DOCUMENT_ENTITY_TYPES)[number];

/** Allowed upload types, verified by magic bytes (not just the declared MIME type). */
export const ALLOWED_FILE_TYPES: Array<{ mime: string; ext: string; magic: (b: Buffer) => boolean }> = [
  { mime: 'application/pdf', ext: 'pdf', magic: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { mime: 'image/jpeg', ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mime: 'image/png',
    ext: 'png',
    magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    mime: 'image/webp',
    ext: 'webp',
    magic: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
];

export function detectFileType(buffer: Buffer): { mime: string; ext: string } | null {
  const match = ALLOWED_FILE_TYPES.find((t) => buffer.length >= 12 && t.magic(buffer));
  return match ? { mime: match.mime, ext: match.ext } : null;
}
