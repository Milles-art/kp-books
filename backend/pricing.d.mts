export type BookPricing = {
  priceTzs: number;
  minPaymentTzs: number;
  samplePages: number;
  blockSize: number;
  pageCount: number;
};

export function pagesOpenedByPayment(pricing: BookPricing, paidTzs: number): number;
export function amountToReach(pricing: BookPricing, paidTzs: number, targetPages: number): number;
