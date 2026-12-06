import type { SystemSettings } from '../settings/settings.defaults.js';
import type { ProductSnapshot } from './schemas/product-snapshot.schema.js';

export interface LoanGlAccounts {
  loanPrincipal: string;
  interestIncome: string;
  penaltyIncome: string;
  processingFeeIncome: string;
  documentationFeeIncome: string;
}

/** Product-level GL overrides win over the company-wide mapping in settings. */
export function resolveLoanGl(product: Pick<ProductSnapshot, 'glMapping'>, defaults: SystemSettings['glMapping']): LoanGlAccounts {
  const p = product.glMapping ?? {};
  return {
    loanPrincipal: p.loanPrincipal || defaults.loanPrincipal,
    interestIncome: p.interestIncome || defaults.interestIncome,
    penaltyIncome: p.penaltyIncome || defaults.penaltyIncome,
    processingFeeIncome: p.processingFeeIncome || defaults.processingFeeIncome,
    documentationFeeIncome: p.documentationFeeIncome || defaults.documentationFeeIncome,
  };
}
