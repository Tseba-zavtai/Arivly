import type { ProductAndroidOneTimePurchaseOfferDetail } from 'expo-iap';

export const DAN_GOOGLE_OFFER_ID = 'dan-verified';
// Never select an arbitrary first offer: a phone account must pay the regular price.
export function selectGooglePurchaseOffer(offers: ProductAndroidOneTimePurchaseOfferDetail[] | null | undefined, danVerified: boolean, productId?: string) {
  if (productId === 'mn.tureestei.app.bump') danVerified = false;
  if (danVerified) return offers?.find(offer => offer.offerId === DAN_GOOGLE_OFFER_ID
    && offer.discountDisplayInfo?.percentageDiscount === 10 && !!offer.offerToken
    && !offer.rentalDetailsAndroid && !offer.preorderDetailsAndroid);
  return offers?.find(offer => !offer.offerId && !offer.discountDisplayInfo && !offer.rentalDetailsAndroid && !offer.preorderDetailsAndroid);
}
