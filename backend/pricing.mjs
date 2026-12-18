/** @typedef {{priceTzs: number, minPaymentTzs: number, samplePages: number, blockSize: number, pageCount: number}} BookPricing */

/** @param {BookPricing} pricing @param {number} paidTzs */
export function pagesOpenedByPayment(pricing, paidTzs) {
  const sample = Math.min(pricing.samplePages, pricing.pageCount);
  if (paidTzs >= pricing.priceTzs) return pricing.pageCount;
  if (paidTzs < pricing.minPaymentTzs) return sample;
  const blocks = Math.ceil((pricing.pageCount - sample) / pricing.blockSize);
  const purchased = Math.floor((paidTzs * blocks) / pricing.priceTzs);
  return Math.min(pricing.pageCount, sample + purchased * pricing.blockSize);
}

/** @param {BookPricing} pricing @param {number} paidTzs @param {number} targetPages */
export function amountToReach(pricing, paidTzs, targetPages) {
  if (pagesOpenedByPayment(pricing, paidTzs) >= targetPages) return 0;
  const remaining = Math.max(0, pricing.priceTzs - paidTzs);
  let low = 0;
  let high = remaining;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (pagesOpenedByPayment(pricing, paidTzs + middle) >= targetPages) high = middle;
    else low = middle + 1;
  }
  return Math.min(remaining, Math.max(low, pricing.minPaymentTzs));
}
