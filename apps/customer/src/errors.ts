import { ApiClientError } from '@jays/api-client';
import type { MessageKey } from '@jays/i18n';

export function errorKey(error: unknown): { key: MessageKey; seconds: number } {
  if (!(error instanceof ApiClientError)) return { key: 'common.error', seconds: 0 };
  const seconds = error.retryAfterSeconds ?? 60;
  if (error.isNetworkError) return { key: 'common.offline', seconds };
  const map: Record<string, MessageKey> = {
    INVALID_CREDENTIALS: 'auth.error.invalidCredentials',
    TWO_FACTOR_REQUIRED: 'error.twoFactorRequired',
    INVALID_TWO_FACTOR_CODE: 'error.twoFactorInvalid',
    OTP_INVALID: 'auth.error.otpInvalid',
    OTP_EXPIRED: 'auth.error.otpExpired',
    OTP_ATTEMPTS_EXCEEDED: 'auth.error.otpLocked',
    RATE_LIMITED: 'auth.error.rateLimited',
    OTP_RESEND_COOLDOWN: 'auth.error.rateLimited',
    OTP_SEND_LIMIT: 'auth.error.rateLimited',
    VALIDATION_FAILED: 'auth.error.validation',
    SMS_UNAVAILABLE: 'auth.error.smsUnavailable',
    OUT_OF_STOCK: 'error.outOfStock',
    INSUFFICIENT_STOCK: 'error.outOfStock',
    QUOTE_STALE: 'error.quoteStale',
    GOODS_LIMIT: 'ps.error.goodsLimit',
    TOO_MANY_OPEN_REQUESTS: 'ps.error.tooMany',
    REQUEST_NOT_OPEN: 'ps.error.notOpen',
    QUOTE_NOT_OPEN: 'ps.error.notOpen',
    QUOTE_EXPIRED: 'error.quoteExpired',
    DELIVERY_UNAVAILABLE: 'error.deliveryUnavailable',
    NO_DELIVERY_ZONE: 'error.deliveryUnavailable',
    CART_NOT_READY: 'error.cartNotReady',
    PAYMENT_PROVIDER_UNAVAILABLE: 'error.paymentUnavailable',
    SLOT_UNAVAILABLE: 'error.slotUnavailable',
    ADDON_NOT_AVAILABLE: 'error.addonUnavailable',
    TOO_MANY_ADDONS: 'error.tooManyAddons',
    DURATION_TOO_LONG: 'error.durationTooLong',
    WAITLIST_LIMIT: 'error.waitlistLimit',
    HOLD_LIMIT: 'error.holdLimit',
    HOLD_EXPIRED: 'error.holdExpired',
    CANCEL_TOO_LATE: 'error.cancelTooLate',
    RESCHEDULE_NOT_ALLOWED: 'error.rescheduleNotAllowed',
    OUTSIDE_BOOKING_WINDOW: 'error.outsideWindow',
    NOT_REFUNDABLE: 'error.notRefundable',
    RETURN_OPEN: 'error.returnOpen',
    RETURN_WINDOW_CLOSED: 'error.returnWindowClosed',
    ITEM_NOT_RETURNABLE: 'returns.itemFaultyOnly',
    DELIVERY_METHOD_UNAVAILABLE: 'error.deliveryMethodUnavailable',
    RETURN_EXCEEDS_PURCHASE: 'error.returnExceedsPurchase',
    ALREADY_REVIEWED: 'error.alreadyReviewed',
    NOT_REVIEWABLE: 'error.notReviewable',
    INVALID_TRANSITION: 'care.changed',
    VERSION_CONFLICT: 'care.changed',
    PASSWORD_INCORRECT: 'error.passwordIncorrect',
    DELETION_PENDING: 'error.deletionPending',
    ACCOUNT_HAS_OPEN_ACTIVITY: 'error.openActivity',
    INVALID_UNSUBSCRIBE_LINK: 'unsubscribe.invalid',
    FILE_INFECTED: 'error.fileInfected',
    UPLOAD_FAILED: 'error.uploadFailed',
    SCANNER_UNAVAILABLE: 'error.scannerUnavailable',
    FILE_TYPE_MISMATCH: 'error.fileType',
    FILE_TOO_LARGE: 'error.fileTooLarge',
    FILE_EMPTY: 'error.fileType',
    UPLOAD_EXPIRED: 'error.uploadExpired',
    UPLOAD_MISSING: 'error.uploadExpired',
    TOO_MANY_ATTACHMENTS: 'error.tooManyAttachments',
    HOME_SERVICES_NOT_AVAILABLE: 'error.homeUnavailable',
    LOCATION_NOT_OFFERED: 'error.homeUnavailable',
    ADDRESS_NOT_COVERED: 'book.notCovered',
    BELOW_HOME_MINIMUM: 'error.belowHomeMinimum',
    EMIRATE_NOT_AVAILABLE: 'error.emirateUnavailable',
    WISHLIST_FULL: 'error.wishlistFull',
    STOCK_ALERTS_FULL: 'error.stockAlertsFull',
    IN_STOCK: 'error.inStockNow',
    ACCOUNT_RESTRICTED: 'auth.error.restricted',
    PROMO_INVALID: 'promo.reason.NOT_FOUND',
    SAVED_VENUES_FULL: 'error.savedVenuesFull',
    WRONG_PASSWORD: 'error.passwordIncorrect',
    SAME_PASSWORD: 'error.samePassword',
  };
  return { key: map[error.code] ?? 'common.error', seconds };
}

export type PromoReason =
  | 'NOT_FOUND'
  | 'NOT_STARTED'
  | 'EXPIRED'
  | 'PAUSED'
  | 'WRONG_MODE'
  | 'MIN_SUBTOTAL'
  | 'USAGE_LIMIT'
  | 'CUSTOMER_LIMIT'
  | 'NOT_ELIGIBLE'
  | 'FIRST_PURCHASE_ONLY';
const PROMO_REASONS: readonly PromoReason[] = [
  'NOT_FOUND',
  'NOT_STARTED',
  'EXPIRED',
  'PAUSED',
  'WRONG_MODE',
  'MIN_SUBTOTAL',
  'USAGE_LIMIT',
  'CUSTOMER_LIMIT',
  'NOT_ELIGIBLE',
  'FIRST_PURCHASE_ONLY',
];

/** Why the server refused a promotion code, or null when the error is about something else. */
export function promoReason(error: unknown): PromoReason | null {
  if (!(error instanceof ApiClientError) || error.code !== 'PROMO_INVALID') return null;
  const reason = error.fieldErrors['promoCode']?.[0];
  return PROMO_REASONS.find((r) => r === reason) ?? 'NOT_FOUND';
}
