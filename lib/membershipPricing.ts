// Display estimate only. The server determines membership and the invoice amount.
export function qpayMemberPrice(basePrice: number, danVerified: boolean, planId: string): number {
  return danVerified && planId !== 'bump' ? Math.round(basePrice * 0.9) : basePrice;
}
