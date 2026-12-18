const TSH = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** Formats whole shillings, e.g. 18000 -> "TSh 18,000". */
export function formatTsh(amount: number): string {
  return `TSh ${TSH.format(amount)}`;
}
