/** Sri Lanka administrative geography (9 provinces, 25 districts). */
export const PROVINCE_DISTRICTS = {
  Western: ['Colombo', 'Gampaha', 'Kalutara'],
  Central: ['Kandy', 'Matale', 'Nuwara Eliya'],
  Southern: ['Galle', 'Matara', 'Hambantota'],
  Northern: ['Jaffna', 'Kilinochchi', 'Mannar', 'Vavuniya', 'Mullaitivu'],
  Eastern: ['Batticaloa', 'Ampara', 'Trincomalee'],
  'North Western': ['Kurunegala', 'Puttalam'],
  'North Central': ['Anuradhapura', 'Polonnaruwa'],
  Uva: ['Badulla', 'Monaragala'],
  Sabaragamuwa: ['Ratnapura', 'Kegalle'],
} as const;

export type Province = keyof typeof PROVINCE_DISTRICTS;
export const PROVINCES = Object.keys(PROVINCE_DISTRICTS) as Province[];
export const DISTRICTS: string[] = Object.values(PROVINCE_DISTRICTS).flat();

export function provinceOfDistrict(district: string): Province | undefined {
  return PROVINCES.find((p) => (PROVINCE_DISTRICTS[p] as readonly string[]).includes(district));
}
