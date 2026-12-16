import type { ColumnType, Generated, Insertable, Selectable, Updateable } from 'kysely';

/**
 * Kysely table types for the SQL migrations in ../migrations (ADR-0004).
 *
 * These are written by hand next to the SQL. `schema.int.test.ts` compares every table and column
 * here with the live database after migrating, so the two cannot drift silently.
 */

type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;

/** Payment providers with an adapter (ADR-0030). */
export type PaymentProviderName = 'mock' | 'stripe';
type CreatedAt = ColumnType<Date, Date | string | undefined, never>;
type UpdatedAt = ColumnType<Date, never, never>;
type Id = Generated<string>;
type Localized = ColumnType<{ en: string; ar: string }, string, string>;
type Json<T = unknown> = ColumnType<T, string, string>;

export interface EmiratesTable {
  id: Id;
  code: string;
  name: Localized;
  enabled: Generated<boolean>;
  sort_order: number;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type UserStatus = 'pending_verification' | 'active' | 'restricted' | 'deactivated';

export interface UsersTable {
  id: Id;
  /** Staging demonstration data (ADR-0038). */
  is_demo: Generated<boolean>;
  email: string | null;
  email_verified_at: Timestamp | null;
  phone: string | null;
  phone_verified_at: Timestamp | null;
  password_hash: string;
  status: Generated<UserStatus>;
  display_name: string | null;
  locale: Generated<'en' | 'ar'>;
  emirate_code: string | null;
  preferred_mode: 'shop' | 'services' | null;
  terms_version: string;
  terms_accepted_at: Timestamp;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  marketing_email: Generated<boolean>;
  marketing_sms: Generated<boolean>;
  marketing_push: Generated<boolean>;
  notify_email: Generated<boolean>;
  notify_sms: Generated<boolean>;
  notify_push: Generated<boolean>;
  muted_notification_types: ColumnType<string[], string[] | undefined, string[]>;
  deleted_at: Timestamp | null;
  restricted_reason: string | null;
  restricted_at: Timestamp | null;
  /** Optional two-factor sign-in (ADR-0046): sealed TOTP secrets and the last used step. */
  mfa_secret_enc: string | null;
  mfa_pending_secret_enc: string | null;
  mfa_enabled_at: Timestamp | null;
  mfa_last_step: ColumnType<string | null, number | null | undefined, number | null>;
}

export type ChallengePurpose = 'verify_contact' | 'password_reset';
export type ContactChannel = 'email' | 'sms';

export interface VerificationChallengesTable {
  id: Id;
  user_id: string | null;
  purpose: ChallengePurpose;
  channel: ContactChannel;
  destination: string;
  code_hash: string;
  expires_at: Timestamp;
  resend_available_at: Timestamp;
  send_count: Generated<number>;
  attempts: Generated<number>;
  max_attempts: number;
  consumed_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

/** `account_deleted` is for user sessions only (migration 0008). */
export type RevokeReason =
  | 'logout'
  | 'refresh_reuse'
  | 'password_reset'
  | 'admin'
  | 'account_deleted'
  | 'password_change'
  | 'user';

interface SessionColumns {
  id: Id;
  refresh_hash: string;
  generation: Generated<number>;
  expires_at: Timestamp;
  absolute_expires_at: Timestamp;
  last_used_at: Timestamp;
  revoked_at: Timestamp | null;
  revoke_reason: RevokeReason | null;
  user_agent: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface SessionsTable extends SessionColumns {
  user_id: string;
}

export interface AdminSessionsTable extends SessionColumns {
  admin_id: string;
}

export interface AddressesTable {
  id: Id;
  user_id: string;
  label: string | null;
  emirate_code: string;
  area: string;
  street: string;
  building: string;
  unit: string | null;
  directions: string | null;
  // numeric comes back from pg as a string to avoid float rounding.
  latitude: ColumnType<string | null, number | null | undefined, number | null>;
  longitude: ColumnType<string | null, number | null | undefined, number | null>;
  is_default: Generated<boolean>;
  archived_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type BusinessStatus =
  'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'suspended';

export interface BusinessesTable {
  id: Id;
  /** Staging demonstration data (ADR-0038). */
  is_demo: Generated<boolean>;
  display_name: Localized;
  status: Generated<BusinessStatus>;
  legal_name: string | null;
  license_expiry: ColumnType<Date | null, string | null | undefined, string | null>;
  tax_id: string | null;
  psp_account_ref: string | null;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  trade_license_number: string | null;
  license_authority: string | null;
  tax_registered: Generated<boolean>;
  address_emirate_code: string | null;
  address_area: string | null;
  address_street: string | null;
  address_building: string | null;
  address_unit: string | null;
  agreement_version: string | null;
  agreement_accepted_at: Timestamp | null;
  agreement_accepted_by: string | null;
  submitted_at: Timestamp | null;
  reviewed_at: Timestamp | null;
  reviewed_by: string | null;
  review_reason: string | null;
  suspended_at: Timestamp | null;
  suspension_reason: string | null;
  version: Generated<number>;
  /** Migration 0016 (ADR-0029). */
  return_window_days: Generated<number>;
  return_policy_note: LocalizedOrNull;
  psp_account_id: string | null;
  psp_account_provider: PaymentProviderName | null;
  psp_details_submitted: Generated<boolean>;
  psp_payouts_enabled: Generated<boolean>;
  psp_account_updated_at: Timestamp | null;
}

export type MembershipStatus = 'invited' | 'active' | 'removed';

export interface MembershipsTable {
  id: Id;
  business_id: string;
  user_id: string;
  permissions: ColumnType<string[], string[], string[]>;
  status: MembershipStatus;
  invited_by: string | null;
  accepted_at: Timestamp | null;
  removed_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type BusinessModeStatus =
  'onboarding' | 'pending_review' | 'active' | 'rejected' | 'suspended';

export interface BusinessModesTable {
  id: Id;
  business_id: string;
  mode: 'shop' | 'services';
  status: Generated<BusinessModeStatus>;
  activated_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  submitted_at: Timestamp | null;
  reviewed_at: Timestamp | null;
  review_reason: string | null;
}

export type AdminStatus = 'invited' | 'active' | 'suspended';

export interface AdminAccountsTable {
  id: Id;
  email: string;
  display_name: string;
  password_hash: string | null;
  status: Generated<AdminStatus>;
  mfa_secret_enc: string | null;
  mfa_enabled_at: Timestamp | null;
  // bigint comes back from pg as a string.
  mfa_last_step: ColumnType<string | null, number | null | undefined, number | null>;
  invite_token_hash: string | null;
  invite_expires_at: Timestamp | null;
  invited_by: string | null;
  muted_alert_types: ColumnType<string[], string[] | undefined, string[]>;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface AdminRolesTable {
  id: Id;
  admin_id: string;
  role: string;
  granted_by: string | null;
  created_at: CreatedAt;
}

export interface AuditLogsTable {
  id: Id;
  actor_type: 'user' | 'admin' | 'system';
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  business_id: string | null;
  reason: string | null;
  redacted_diff: Json | null;
  request_id: string | null;
  created_at: CreatedAt;
}

export interface OutboxTable {
  id: Id;
  event_type: string;
  payload: Json;
  status: Generated<'pending' | 'processing' | 'sent' | 'failed'>;
  attempts: Generated<number>;
  available_at: Timestamp;
  last_error: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type DocumentKind =
  'trade_license' | 'tax_certificate' | 'owner_identity' | 'other' | 'home_service_license';
export type DocumentStatus = 'pending_upload' | 'clean' | 'infected' | 'rejected' | 'archived';
export type UploadRejection = 'type_mismatch' | 'too_large' | 'empty' | 'malware' | 'dimensions';

export interface VerificationDocumentsTable {
  id: Id;
  business_id: string;
  kind: DocumentKind;
  object_key: string;
  file_name: string;
  content_type: string;
  declared_size_bytes: number;
  size_bytes: number | null;
  sha256: string | null;
  status: Generated<DocumentStatus>;
  rejection_reason: UploadRejection | null;
  upload_expires_at: Timestamp;
  uploaded_at: Timestamp | null;
  uploaded_by: string;
  archived_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type MediaPurpose =
  'storefront_logo' | 'storefront_banner' | 'product_image' | 'portfolio_image';

export interface MediaTable {
  id: Id;
  business_id: string;
  purpose: MediaPurpose;
  object_key: string;
  content_type: string;
  declared_size_bytes: number;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  status: Generated<'pending_upload' | 'ready' | 'rejected'>;
  rejection_reason: UploadRejection | null;
  upload_expires_at: Timestamp;
  uploaded_at: Timestamp | null;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

type LocalizedOrNull = ColumnType<
  { en: string; ar: string } | null,
  string | null | undefined,
  string | null
>;

export interface StorefrontsTable {
  id: Id;
  business_id: string;
  name: LocalizedOrNull;
  description: LocalizedOrNull;
  logo_media_id: string | null;
  banner_media_id: string | null;
  live_name: LocalizedOrNull;
  live_description: LocalizedOrNull;
  live_logo_media_id: string | null;
  live_banner_media_id: string | null;
  published_at: Timestamp | null;
  changes_submitted_at: Timestamp | null;
  changes_review_reason: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface CategoriesTable {
  id: Id;
  parent_id: string | null;
  mode: 'shop' | 'services';
  slug: string;
  name: Localized;
  /** Set by trigger from the parent. */
  depth: Generated<number>;
  sort_order: Generated<number>;
  status: Generated<'active' | 'archived'>;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  /** Switched off by an admin without archiving (migration 0009). */
  enabled: Generated<boolean>;
  returnable: Generated<boolean>;
}

export interface BrandsTable {
  id: Id;
  slug: string;
  name: Localized;
  status: Generated<'active' | 'archived'>;
  created_by: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type TaxClass = 'standard' | 'zero_rated' | 'exempt';

export interface TaxRatesTable {
  id: Id;
  tax_class: TaxClass;
  rate_bps: number;
  effective_at: Timestamp;
  created_at: CreatedAt;
}

export type ProductStatus =
  'draft' | 'submitted' | 'active' | 'rejected' | 'suspended' | 'archived';

export interface ProductsTable {
  id: Id;
  business_id: string;
  mode: Generated<'shop'>;
  category_id: string;
  brand_id: string | null;
  title: Localized;
  description: Localized;
  details: LocalizedOrNull;
  return_eligible: Generated<boolean>;
  status: Generated<ProductStatus>;
  live_title: LocalizedOrNull;
  live_description: LocalizedOrNull;
  live_details: LocalizedOrNull;
  live_category_id: string | null;
  live_brand_id: string | null;
  live_return_eligible: boolean | null;
  live_media_ids: ColumnType<string[], string[] | undefined, string[]>;
  published_at: Timestamp | null;
  submitted_at: Timestamp | null;
  changes_submitted_at: Timestamp | null;
  reviewed_at: Timestamp | null;
  reviewed_by: string | null;
  review_reason: string | null;
  suspension_reason: string | null;
  archived_at: Timestamp | null;
  version: Generated<number>;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface ProductMediaTable {
  product_id: string;
  business_id: string;
  media_id: string;
  sort_order: number;
  created_at: CreatedAt;
}

export interface VariantsTable {
  id: Id;
  product_id: string;
  business_id: string;
  sku: string;
  name: Localized;
  barcode: string | null;
  price_fils: number;
  tax_class: Generated<TaxClass>;
  stock_on_hand: Generated<number>;
  stock_reserved: Generated<number>;
  low_stock_threshold: Generated<number>;
  weight_grams: number | null;
  sort_order: Generated<number>;
  status: Generated<'active' | 'archived'>;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  compare_at_fils: number | null;
  low_stock_alerted_at: Timestamp | null;
}

export type StockReason =
  'initial_stock' | 'restock' | 'damaged' | 'lost' | 'correction' | 'return_restock' | 'sale';

export interface StockMovementsTable {
  id: Id;
  variant_id: string;
  business_id: string;
  delta: number;
  reason: StockReason;
  note: string | null;
  order_id: string | null;
  actor_type: 'user' | 'admin' | 'system';
  actor_id: string | null;
  on_hand_after: number;
  created_at: CreatedAt;
}

export interface DeliveryZonesTable {
  id: Id;
  business_id: string;
  emirate_code: string;
  fee_fils: number;
  free_over_fils: number | null;
  min_days: number;
  max_days: number;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  method: Generated<'standard' | 'express'>;
}

export interface CartsTable {
  id: Id;
  user_id: string | null;
  guest_token_hash: string | null;
  status: Generated<'active' | 'merged'>;
  merged_into: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface CartItemsTable {
  id: Id;
  cart_id: string;
  variant_id: string;
  qty: number;
  price_seen_fils: number;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

interface Totals {
  subtotal_fils: number;
  delivery_fils: number;
  discount_fils: Generated<number>;
  tax_fils: number;
  total_fils: number;
}

/** The customer service fee the customer pays on top of the goods (ADR-0049). */
interface CustomerFee {
  service_fee_fils: Generated<number>;
  service_fee_vat_fils: Generated<number>;
}

export interface QuotesTable extends Totals, CustomerFee {
  id: Id;
  user_id: string;
  cart_id: string;
  address_id: string;
  address_snapshot: Json;
  breakdown: Json;
  currency: Generated<'AED'>;
  expires_at: Timestamp;
  created_at: CreatedAt;
}

export type OrderStatus =
  'pending_payment' | 'paid' | 'failed' | 'expired' | 'partially_refunded' | 'refunded';

export interface OrdersTable extends Totals, CustomerFee {
  id: Id;
  user_id: string;
  quote_id: string;
  cart_id: string;
  status: Generated<OrderStatus>;
  currency: Generated<'AED'>;
  address_snapshot: Json;
  payment_expires_at: Timestamp;
  paid_at: Timestamp | null;
  failed_at: Timestamp | null;
  expired_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type MerchantOrderStatus =
  'pending_payment' | 'paid' | 'processing' | 'shipped' | 'delivered' | 'canceled';

export interface MerchantOrdersTable extends Totals {
  id: Id;
  order_id: string;
  business_id: string;
  status: Generated<MerchantOrderStatus>;
  cancel_reason:
    'payment_failed' | 'payment_expired' | 'customer_request' | 'merchant_request' | null;
  delivery_snapshot: Json;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  delivered_at: Timestamp | null;
  processing_at: Timestamp | null;
  shipped_at: Timestamp | null;
  canceled_at: Timestamp | null;
  carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  return_window_days: Generated<number | null>;
  delivery_partner: Generated<'mock' | null>;
  /** The seller's pricing model at the quote, and the platform's fee on this suborder. */
  pricing_model: Generated<PricingModelName>;
  plan_key: string | null;
  service_fee_fils: Generated<number>;
  service_fee_vat_bps: Generated<number>;
  service_fee_vat_fils: Generated<number>;
}

export interface OrderItemsTable {
  id: Id;
  order_id: string;
  merchant_order_id: string;
  business_id: string;
  product_id: string;
  variant_id: string;
  qty: number;
  unit_price_fils: number;
  line_total_fils: number;
  discount_fils: Generated<number>;
  tax_class: TaxClass;
  tax_rate_bps: number;
  tax_fils: number;
  snapshot: Json;
  created_at: CreatedAt;
  returnable: Generated<boolean>;
  service_fee_rule_id: string | null;
  service_fee_bps: Generated<number>;
  service_fee_base_fils: Generated<number>;
  service_fee_fils: Generated<number>;
}

export interface ReservationsTable {
  id: Id;
  order_id: string;
  variant_id: string;
  business_id: string;
  qty: number;
  expires_at: Timestamp;
  status: Generated<'active' | 'converted' | 'released'>;
  released_reason: 'payment_failed' | 'expired' | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type PaymentStatus =
  | 'requires_payment'
  | 'succeeded'
  | 'failed'
  | 'refund_pending'
  | 'partially_refunded'
  | 'refunded'
  | 'refund_failed';

export interface PaymentsTable {
  id: Id;
  target_type: 'order' | 'booking';
  order_id: string | null;
  provider: PaymentProviderName;
  provider_intent_id: string | null;
  idempotency_key: string;
  amount_fils: number;
  currency: Generated<'AED'>;
  status: Generated<PaymentStatus>;
  client_secret: string | null;
  failure_code: string | null;
  needs_attention: Generated<boolean>;
  succeeded_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  booking_id: string | null;
  reconciled_at: Timestamp | null;
}

export type RefundReason =
  | 'late_payment'
  | 'customer_cancellation'
  | 'business_cancellation'
  | 'no_show'
  | 'admin'
  | 'return';

export interface RefundsTable {
  id: Id;
  payment_id: string;
  amount_fils: number;
  reason: RefundReason;
  status: Generated<'pending' | 'succeeded' | 'failed'>;
  provider_ref: string | null;
  failure_code: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  merchant_order_id: string | null;
  refund_request_id: string | null;
  return_request_id: string | null;
  non_commissionable_fils: number | null;
  /** The part of amount_fils that returns the customer service fee and its VAT. */
  service_fee_fils: Generated<number>;
  service_fee_vat_fils: Generated<number>;
}

export interface WebhookEventsTable {
  id: Id;
  provider: PaymentProviderName;
  event_id: string;
  event_type: string;
  payload_hash: string;
  outcome: Generated<string>;
  received_at: CreatedAt;
}

export interface IdempotencyKeysTable {
  id: Id;
  actor_type: 'user' | 'admin';
  actor_id: string;
  route: string;
  key: string;
  request_hash: string;
  status: Generated<'in_progress' | 'completed'>;
  response_status: number | null;
  response_body: Json | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

// Phase 4: services and booking ---------------------------------------------------------------

export interface BranchesTable {
  id: Id;
  business_id: string;
  name: Localized;
  emirate_code: string;
  area: string;
  street: string;
  building: string;
  latitude: ColumnType<string | null, number | null | undefined, number | null>;
  longitude: ColumnType<string | null, number | null | undefined, number | null>;
  timezone: Generated<string>;
  status: Generated<'active' | 'archived'>;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface BranchHoursTable {
  branch_id: string;
  weekday: number;
  opens_at: string;
  closes_at: string;
}

export interface BranchClosuresTable {
  id: Id;
  branch_id: string;
  starts_at: Timestamp;
  ends_at: Timestamp;
  reason: string | null;
  created_by: string;
  created_at: CreatedAt;
}

export type ServiceStatus = 'active' | 'suspended' | 'archived';
export type ServiceLocationMode = 'in_venue' | 'home' | 'both';

export interface ServicesTable {
  id: Id;
  business_id: string;
  mode: Generated<'services'>;
  category_id: string;
  title: Localized;
  description: Localized;
  price_fils: number;
  tax_class: Generated<TaxClass>;
  duration_min: number;
  buffer_before_min: Generated<number>;
  buffer_after_min: Generated<number>;
  cancel_cutoff_hours: Generated<number>;
  late_cancel_refund_bps: Generated<number>;
  status: Generated<ServiceStatus>;
  suspension_reason: string | null;
  version: Generated<number>;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  location_mode: Generated<ServiceLocationMode>;
  no_show_refund_bps: Generated<number>;
}

export interface BranchServicesTable {
  branch_id: string;
  service_id: string;
  business_id: string;
}

export interface StaffTable {
  id: Id;
  business_id: string;
  membership_id: string | null;
  display_name: string;
  status: Generated<'active' | 'archived'>;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  bio: LocalizedOrNull;
}

export interface StaffBranchesTable {
  staff_id: string;
  branch_id: string;
  business_id: string;
}

export interface StaffServicesTable {
  staff_id: string;
  service_id: string;
  business_id: string;
}

export interface ShiftsTable {
  id: Id;
  staff_id: string;
  branch_id: string;
  business_id: string;
  weekday: number;
  starts_at: string;
  ends_at: string;
  created_at: CreatedAt;
}

export type BlockKind = 'break' | 'leave' | 'other';

export interface ScheduleBlocksTable {
  id: Id;
  staff_id: string;
  business_id: string;
  starts_at: Timestamp;
  ends_at: Timestamp;
  kind: BlockKind;
  reason: string | null;
  created_by: string;
  created_at: CreatedAt;
}

export type BookingStatus =
  'held' | 'confirmed' | 'checked_in' | 'completed' | 'canceled' | 'no_show' | 'expired';

export interface BookingsTable {
  id: Id;
  user_id: string | null;
  business_id: string;
  branch_id: string;
  service_id: string;
  staff_id: string;
  start_at: Timestamp;
  end_at: Timestamp;
  occupied_start: Timestamp;
  occupied_end: Timestamp;
  status: BookingStatus;
  hold_expires_at: Timestamp | null;
  source: 'customer' | 'manual';
  payment_mode: 'prepaid' | 'pay_at_venue';
  price_fils: number;
  tax_fils: number;
  currency: Generated<'AED'>;
  snapshot: Json;
  policy_snapshot: Json;
  customer_name: string | null;
  customer_phone: string | null;
  note: string | null;
  canceled_by: 'customer' | 'business' | 'system' | null;
  cancel_reason: string | null;
  refund_fils: number | null;
  created_by: string | null;
  confirmed_at: Timestamp | null;
  checked_in_at: Timestamp | null;
  completed_at: Timestamp | null;
  canceled_at: Timestamp | null;
  no_show_at: Timestamp | null;
  expired_at: Timestamp | null;
  rescheduled_count: Generated<number>;
  version: Generated<number>;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  location_type: Generated<'venue' | 'home'>;
  home_address: ColumnType<HomeAddress | null, string | null | undefined, string | null>;
  travel_fee_fils: Generated<number>;
  travel_buffer_min: Generated<number>;
  addons: ColumnType<BookedAddon[], string | undefined, string>;
  addons_fils: Generated<number>;
  reminder_sent_at: Timestamp | null;
  travel_status: 'not_started' | 'on_the_way' | 'arrived' | null;
  /** Promotion discount taken off the service price (price_fils is already net of it). */
  discount_fils: Generated<number>;
  /** Customer service fee, on top of price_fils (ADR-0049). */
  pricing_model: Generated<PricingModelName>;
  plan_key: string | null;
  service_fee_rule_id: string | null;
  service_fee_bps: Generated<number>;
  service_fee_base_fils: Generated<number>;
  service_fee_fils: Generated<number>;
  service_fee_vat_bps: Generated<number>;
  service_fee_vat_fils: Generated<number>;
}

/** An add-on as booked (T13): later edits never change a booking. */
export interface BookedAddon {
  id: string;
  title: { en: string; ar: string };
  priceFils: number;
  durationMin: number;
}

export interface ServiceAddonsTable {
  id: Id;
  business_id: string;
  service_id: string;
  title: Localized;
  price_fils: number;
  duration_min: number;
  status: Generated<'active' | 'archived'>;
  sort_order: Generated<number>;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface PortfolioItemsTable {
  id: Id;
  business_id: string;
  media_id: string;
  service_id: string | null;
  staff_id: string | null;
  caption: LocalizedOrNull;
  sort_order: Generated<number>;
  created_by: string;
  created_at: CreatedAt;
}

export type WaitlistStatus = 'active' | 'notified' | 'canceled' | 'expired';

export interface BookingWaitlistTable {
  id: Id;
  user_id: string;
  business_id: string;
  branch_id: string;
  service_id: string;
  staff_id: string | null;
  /** A local date; read it with to_char to avoid time zone shifts. */
  date: ColumnType<Date, string, string>;
  window_start: Generated<string>;
  window_end: Generated<string>;
  status: Generated<WaitlistStatus>;
  notified_booking_id: string | null;
  notified_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

/** The customer's address as booked for a home visit (T13). */
export interface HomeAddress {
  addressId: string;
  label: string | null;
  emirate: string;
  area: string;
  street: string;
  building: string;
  unit: string | null;
  directions: string | null;
}

export interface WishlistItemsTable {
  user_id: string;
  product_id: string;
  created_at: CreatedAt;
}

export interface StockAlertsTable {
  id: Id;
  user_id: string;
  variant_id: string;
  created_at: CreatedAt;
  notified_at: Timestamp | null;
}

export type HomeServiceStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'suspended';

export interface HomeServiceProfilesTable {
  business_id: string;
  status: Generated<HomeServiceStatus>;
  license_number: string | null;
  license_authority: string | null;
  license_expiry: ColumnType<Date | null, string | null | undefined, string | null>;
  license_document_id: string | null;
  travel_buffer_min: Generated<number>;
  min_order_fils: Generated<number>;
  submitted_at: Timestamp | null;
  reviewed_at: Timestamp | null;
  reviewed_by: string | null;
  review_reason: string | null;
  version: Generated<number>;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface HomeServiceAreasTable {
  id: Id;
  business_id: string;
  emirate_code: string;
  area: string | null;
  travel_fee_fils: number;
  created_at: CreatedAt;
}

// Phase 5: finance (ADR-0015) -------------------------------------------------------------------

export type FinanceMode = 'shop' | 'services';

export interface FeeRulesTable {
  id: Id;
  mode: FinanceMode;
  business_id: string | null;
  commission_bps: number;
  effective_at: Timestamp;
  reason: string;
  created_by: string | null;
  created_at: CreatedAt;
  category_id: string | null;
}

export type FinanceSettingKey =
  | 'refund_approval_threshold_fils'
  | 'payout_dispute_window_days'
  | 'payout_minimum_fils'
  | 'platform_vat_registered'
  | 'commission_vat_bps'
  | 'payout_weekday'
  | 'processing_fee_bps'
  | 'processing_fee_fixed_fils'
  | 'processing_fee_bearer'
  | 'service_fee_min_fils'
  | 'service_fee_max_fils'
  | 'subscription_grace_days'
  | 'subscription_invoice_lead_days'
  | 'founding_offer_days'
  | 'annual_refund_window_days'
  | 'shopper_service_fee_bps'
  | 'shopper_goods_limit_fils'
  | 'gift_arrangement_commission_bps'
  | 'shopper_labour_commission_bps';

export interface FinanceSettingsTable {
  id: Id;
  key: FinanceSettingKey;
  value: number;
  effective_at: Timestamp;
  reason: string;
  created_by: string | null;
  created_at: CreatedAt;
}

export type PayoutStatus = 'pending' | 'paid' | 'failed';

export interface PayoutsTable {
  id: Id;
  business_id: string;
  amount_fils: number;
  currency: Generated<'AED'>;
  status: Generated<PayoutStatus>;
  provider: PaymentProviderName;
  provider_ref: string | null;
  failure_code: string | null;
  needs_attention: Generated<boolean>;
  created_by: string | null;
  paid_at: Timestamp | null;
  failed_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type EarningStatus = 'pending' | 'eligible' | 'in_payout' | 'paid_out';

/** 0% commission for a pilot merchant's first 30 days (ADR-0025, ADR-0034). */
export interface PilotPromotionsTable {
  id: Id;
  business_id: string;
  starts_at: Timestamp;
  ends_at: Timestamp;
  founder_approval: string;
  created_by: string;
  created_at: CreatedAt;
  cancelled_at: Timestamp | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
  notified_7d_at: Timestamp | null;
  notified_1d_at: Timestamp | null;
}

/** Invitation links bound to a contact (ADR-0046). Only the token's hash is stored. */
export interface BusinessInvitationsTable {
  id: Id;
  business_id: string;
  token_hash: string;
  contact_kind: 'email' | 'phone';
  contact: string;
  permissions: ColumnType<string[], string[], string[]>;
  invited_by: string;
  expires_at: Timestamp;
  accepted_by: string | null;
  accepted_at: Timestamp | null;
  revoked_at: Timestamp | null;
  created_at: CreatedAt;
}

export interface MerchantEarningsTable {
  id: Id;
  business_id: string;
  source_type: 'merchant_order' | 'booking';
  merchant_order_id: string | null;
  booking_id: string | null;
  payment_id: string;
  mode: FinanceMode;
  gross_fils: number;
  commission_base_fils: number;
  commission_bps: number;
  fee_rule_id: string | null;
  commission_fils: number;
  refunded_fils: Generated<number>;
  commission_refunded_fils: Generated<number>;
  status: Generated<EarningStatus>;
  eligible_at: Timestamp | null;
  payout_id: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  commission_vat_bps: Generated<number>;
  commission_vat_fils: Generated<number>;
  commission_vat_refunded_fils: Generated<number>;
  commission_detail: ColumnType<CommissionDetailLine[], string | undefined, string>;
  non_commissionable_fils: Generated<number>;
  non_commissionable_refunded_fils: Generated<number>;
  pilot_promotion_id: string | null;
  /** Processing fee share copied at capture (A7, ADR-0046). */
  processing_fee_fils: Generated<number>;
  processing_fee_bearer: Generated<'platform' | 'merchant'>;
  /** Generated: the fee when the merchant bears it, else 0. Never written. */
  merchant_fee_fils: ColumnType<number, never, never>;
  /** Customer service fee copied from the order or booking snapshot at capture (ADR-0049). */
  pricing_model: Generated<PricingModelName>;
  service_fee_base_fils: Generated<number>;
  service_fee_fils: Generated<number>;
  service_fee_vat_bps: Generated<number>;
  service_fee_vat_fils: Generated<number>;
  service_fee_refunded_fils: Generated<number>;
  service_fee_vat_refunded_fils: Generated<number>;
  service_fee_processing_fils: Generated<number>;
  service_fee_detail: ColumnType<ServiceFeeDetailLine[], string | undefined, string>;
}

export type PricingModelName = 'legacy_commission' | 'subscription';

/** How one line's service fee was worked out, copied from the order or booking snapshot. */
export interface ServiceFeeDetailLine {
  ref: string;
  feeRuleId: string | null;
  feeBps: number;
  baseFils: number;
  feeFils: number;
}

/** Versioned customer service fee rules (ADR-0049 3.1, M-06). Never edited. */
export interface ServiceFeeRulesTable {
  id: Id;
  mode: FinanceMode;
  plan_key: string | null;
  business_id: string | null;
  category_id: string | null;
  emirate: string | null;
  fee_bps: number;
  effective_at: Timestamp;
  reason: string;
  created_by: string | null;
  created_at: CreatedAt;
}

/** Each business's pricing model over time; no row means legacy commission. Never edited. */
export interface BusinessPricingModelsTable {
  id: Id;
  business_id: string;
  model: PricingModelName;
  plan_key: string | null;
  effective_at: Timestamp;
  reason: string;
  created_by: string | null;
  created_at: CreatedAt;
}

/** A business's plan subscription (migration 0034, ADR-0049 4.1). */
export type SubscriptionStatusName =
  'pending' | 'active' | 'past_due' | 'suspended' | 'canceled' | 'expired';
export type SubscriptionIntervalName = 'month' | 'year';

export interface BusinessSubscriptionsTable {
  id: Id;
  business_id: string;
  plan_key: string;
  billing_interval: SubscriptionIntervalName;
  status: Generated<SubscriptionStatusName>;
  current_period_start: Timestamp | null;
  current_period_end: Timestamp | null;
  period_paid_fils: Generated<number>;
  cancel_at_period_end: Generated<boolean>;
  next_plan_key: string | null;
  next_interval: SubscriptionIntervalName | null;
  past_due_since: Timestamp | null;
  grace_ends_at: Timestamp | null;
  founding_offer: Generated<boolean>;
  started_at: Timestamp | null;
  ended_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export type BillingInvoiceKind = 'initial' | 'renewal' | 'upgrade' | 'addon' | 'ad';
export type BillingInvoiceStatus = 'open' | 'paid' | 'void';
export type BillingPaidVia = 'simulated' | 'bank_transfer' | 'none';

/** JOIE's invoices to businesses, JSI-YYYY-NNNNNN (migration 0034). */
export interface BillingInvoicesTable {
  id: Id;
  number: string;
  business_id: string;
  subscription_id: string;
  kind: BillingInvoiceKind;
  status: Generated<BillingInvoiceStatus>;
  plan_key: string;
  billing_interval: SubscriptionIntervalName;
  price_id: string | null;
  period_start: Timestamp;
  period_end: Timestamp;
  subtotal_fils: number;
  credit_fils: Generated<number>;
  net_fils: number;
  vat_bps: Generated<number>;
  vat_fils: Generated<number>;
  total_fils: number;
  refunded_fils: Generated<number>;
  currency: Generated<string>;
  draft: Generated<boolean>;
  due_at: Timestamp;
  issued_at: Timestamp;
  paid_at: Timestamp | null;
  paid_via: BillingPaidVia | null;
  voided_at: Timestamp | null;
  void_reason: string | null;
  provider: string | null;
  provider_intent_id: string | null;
  released_fils: Generated<number>;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface BillingInvoiceLinesTable {
  id: Id;
  invoice_id: string;
  line_no: number;
  kind: 'plan' | 'addon' | 'ad' | 'upgrade_credit' | 'founding_offer';
  product_key: string | null;
  description_en: string;
  description_ar: string;
  quantity: Generated<number>;
  amount_fils: number;
}

/** Manual bank transfers with a second approver (M-01 option B). */
export interface BillingBankTransfersTable {
  id: Id;
  invoice_id: string;
  amount_fils: number;
  bank_reference: string;
  received_on: ColumnType<Date, string, string>;
  status: Generated<'pending_approval' | 'approved' | 'rejected'>;
  recorded_by: string;
  recorded_at: CreatedAt;
  decided_by: string | null;
  decided_at: Timestamp | null;
  decision_note: string | null;
}

export interface BillingRefundsTable {
  id: Id;
  number: string;
  invoice_id: string;
  business_id: string;
  net_fils: number;
  vat_fils: Generated<number>;
  amount_fils: number;
  method: 'simulated' | 'bank_transfer';
  status: Generated<'pending' | 'succeeded' | 'failed'>;
  provider_ref: string | null;
  bank_reference: string | null;
  reason: string;
  created_at: CreatedAt;
  settled_at: Timestamp | null;
  settled_by: string | null;
}

export type SubscriptionEventKind =
  | 'checkout_started'
  | 'activated'
  | 'renewal_invoiced'
  | 'renewed'
  | 'payment_failed'
  | 'past_due'
  | 'suspended'
  | 'reactivated'
  | 'upgrade_started'
  | 'upgraded'
  | 'change_scheduled'
  | 'change_canceled'
  | 'changed'
  | 'cancel_scheduled'
  | 'cancel_reverted'
  | 'canceled'
  | 'expired'
  | 'refunded'
  | 'invoice_voided'
  | 'addon_invoiced'
  | 'addon_added'
  | 'addon_change_scheduled'
  | 'addon_change_canceled'
  | 'addon_changed'
  | 'addon_removed';

export interface SubscriptionEventsTable {
  id: Id;
  subscription_id: string;
  business_id: string;
  kind: SubscriptionEventKind;
  from_status: string | null;
  to_status: string | null;
  plan_key: string | null;
  billing_interval: SubscriptionIntervalName | null;
  invoice_id: string | null;
  actor_type: 'business_user' | 'admin' | 'system' | 'provider';
  actor_id: string | null;
  reason: string | null;
  occurred_at: Timestamp;
  created_at: CreatedAt;
  product_key: string | null;
  quantity: number | null;
}

export type AdPlacementKey =
  | 'home_spotlight'
  | 'featured_product'
  | 'featured_service'
  | 'new_business'
  | 'category_spotlight'
  | 'sponsored_search'
  | 'local_area'
  | 'sponsored_recommendations'
  | 'home_banner';

/** Paid placements on sale (migrations 0037 and 0040). */
export interface AdPlacementsTable {
  key: AdPlacementKey;
  product_key: string;
  unit: 'week' | 'month';
  /** `listing`: one product or one service (Sponsored Recommendations). */
  target: 'business' | 'product' | 'service' | 'listing';
  scope: 'none' | 'category' | 'emirate';
  capacity: number;
  max_units: number;
  updated_at: UpdatedAt;
}

export interface AdBookingsTable {
  id: Id;
  business_id: string;
  subscription_id: string;
  placement: AdPlacementKey;
  product_id: string | null;
  service_id: string | null;
  category_id: string | null;
  emirate_code: string | null;
  starts_at: Timestamp;
  ends_at: Timestamp;
  units: number;
  unit_price_fils: number;
  amount_fils: number;
  invoice_id: string;
  status: 'pending' | 'booked' | 'canceled';
  released_at: Timestamp | null;
  created_by: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  canceled_at: Timestamp | null;
  cancel_reason: string | null;
  /** Custom Homepage Banner words (migration 0040); null for every other placement. */
  banner: ColumnType<AdBanner | null, string | null | undefined, string | null>;
  review_status: Generated<'not_required' | 'awaiting' | 'approved' | 'rejected'>;
  reviewed_by: string | null;
  reviewed_at: Timestamp | null;
  review_reason: string | null;
}

export interface AdBanner {
  headline: { en: string; ar: string };
  body: { en: string; ar: string };
}

export interface AdDailyStatsTable {
  booking_id: string;
  day: string;
  impressions: Generated<number>;
  clicks: Generated<number>;
}

/** Add-ons on a subscription (migration 0036); quantity add-ons add up. */
export interface SubscriptionItemsTable {
  id: Id;
  subscription_id: string;
  business_id: string;
  product_key: string;
  status: 'active' | 'ended';
  quantity: number;
  /** Null keeps the quantity at renewal; 0 removes the add-on at the period end. */
  next_quantity: number | null;
  started_at: Timestamp;
  ended_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface SubscriptionNoticesTable {
  subscription_id: string;
  notice_key: string;
  sent_at: Timestamp;
}

/** How one line's commission was worked out, copied onto the earning at capture. */
export interface CommissionDetailLine {
  ref: string;
  categoryId: string | null;
  feeRuleId: string | null;
  commissionBps: number;
  baseFils: number;
  commissionFils: number;
}

export type TaxDocumentKind =
  | 'customer_invoice'
  | 'customer_credit_note'
  | 'commission_invoice'
  | 'commission_credit_note'
  | 'service_fee_receipt'
  | 'service_fee_credit_note';

export interface TaxDocumentLine {
  description: { en: string; ar: string };
  qty: number;
  totalFils: number;
  vatRateBps: number;
  vatFils: number;
}

export interface TaxParty {
  name: { en: string; ar: string };
  trn: string | null;
  address?: string | null;
  email?: string | null;
}

export interface DocumentSequencesTable {
  issuer_key: string;
  prefix: string;
  year: number;
  last_number: number;
}

export interface TaxDocumentsTable {
  id: Id;
  kind: TaxDocumentKind;
  issuer: 'business' | 'platform';
  business_id: string;
  customer_user_id: string | null;
  number: string;
  earning_id: string;
  source_type: 'merchant_earning' | 'refund' | 'dispute';
  source_id: string;
  credits_document_id: string | null;
  tax_document: boolean;
  seller: ColumnType<TaxParty, string, never>;
  buyer: ColumnType<TaxParty, string, never>;
  lines: ColumnType<TaxDocumentLine[], string, never>;
  net_fils: number;
  vat_fils: number;
  total_fils: number;
  currency: Generated<'AED'>;
  rules_approved: boolean;
  issued_at: Timestamp;
  created_at: CreatedAt;
}

export interface PayoutRunsTable {
  id: Id;
  scheduled_for: ColumnType<Date, string, string>;
  made_eligible: number | null;
  payouts: number | null;
  skipped: number | null;
  finished_at: Timestamp | null;
  created_at: CreatedAt;
}

/** When each request-driven schedule last ran (ADR-0044). */
export interface CronTicksTable {
  schedule: 'minute' | 'five-minutes' | 'hourly';
  last_run_at: Date;
  /** When the last run finished, and which of its steps failed (ADR-0048). */
  last_finished_at: Date | null;
  last_failed_steps: ColumnType<string[], string[] | undefined, string[]>;
}

export type LedgerKind =
  | 'capture'
  | 'late_capture'
  | 'refund'
  | 'late_refund'
  | 'chargeback'
  | 'payout_initiated'
  | 'payout_paid'
  | 'payout_failed'
  | 'processing_fee'
  | 'service_fee'
  | 'service_fee_processing'
  | 'subscription_payment'
  | 'subscription_release'
  | 'subscription_refund'
  | 'ad_release';
export type LedgerSourceType =
  | 'merchant_earning'
  | 'payment'
  | 'refund'
  | 'dispute'
  | 'payout'
  | 'billing_invoice'
  | 'billing_release'
  | 'billing_refund'
  | 'ad_booking';
export type LedgerAccount =
  | 'psp_clearing'
  | 'merchant_payable'
  | 'payouts_in_transit'
  | 'platform_commission'
  | 'platform_output_vat'
  | 'unallocated_receipts'
  | 'processing_fees'
  | 'platform_service_fee'
  | 'subscription_revenue'
  | 'deferred_revenue'
  | 'bank_receipts'
  | 'advertising_revenue';

export interface LedgerTransactionsTable {
  id: Id;
  kind: LedgerKind;
  source_type: LedgerSourceType;
  source_id: string;
  business_id: string | null;
  memo: string | null;
  occurred_at: Timestamp;
  created_at: CreatedAt;
}

export interface LedgerEntriesTable {
  id: Id;
  transaction_id: string;
  account: LedgerAccount;
  business_id: string | null;
  debit_fils: Generated<number>;
  credit_fils: Generated<number>;
  currency: Generated<'AED'>;
  created_at: CreatedAt;
}

export interface RefundRequestsTable {
  id: Id;
  payment_id: string;
  merchant_order_id: string | null;
  amount_fils: number;
  reason: string;
  threshold_fils: number;
  needs_second_approval: boolean;
  status: Generated<'pending_approval' | 'approved' | 'rejected'>;
  requested_by: string;
  decided_by: string | null;
  decision_note: string | null;
  decided_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface DisputesTable {
  id: Id;
  earning_id: string;
  business_id: string;
  amount_fils: number;
  status: Generated<'open' | 'won' | 'lost'>;
  reason: string;
  resolution_note: string | null;
  opened_by: string;
  resolved_by: string | null;
  resolved_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface PayoutHoldsTable {
  id: Id;
  business_id: string;
  reason: string;
  placed_by: string;
  released_by: string | null;
  released_at: Timestamp | null;
  created_at: CreatedAt;
}

export interface ReconciliationRunsTable {
  id: Id;
  provider: PaymentProviderName;
  period_start: Timestamp;
  period_end: Timestamp;
  status: Generated<'running' | 'completed' | 'failed'>;
  checked_count: Generated<number>;
  recovered_count: Generated<number>;
  mismatch_count: Generated<number>;
  started_by: string | null;
  started_at: CreatedAt;
  finished_at: Timestamp | null;
  failure: string | null;
}

export type ReconciliationItemKind =
  | 'recovered_missing_webhook'
  | 'amount_mismatch'
  | 'status_mismatch'
  | 'unknown_at_provider'
  | 'unknown_locally';

export interface ReconciliationItemsTable {
  id: Id;
  run_id: string;
  kind: ReconciliationItemKind;
  object_type: 'payment' | 'refund' | 'payout';
  provider_ref: string | null;
  payment_id: string | null;
  refund_id: string | null;
  payout_id: string | null;
  local_amount_fils: number | null;
  provider_amount_fils: number | null;
  local_status: string | null;
  provider_status: string | null;
  resolved_at: Timestamp | null;
  resolved_by: string | null;
  resolution_note: string | null;
  created_at: CreatedAt;
}

// Phase 6 -----------------------------------------------------------------------------------------

export type MerchantOrderEventStatus =
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'canceled'
  | 'return_requested'
  | 'return_approved'
  | 'return_rejected'
  | 'return_received'
  | 'refunded';

export interface MerchantOrderEventsTable {
  id: Id;
  merchant_order_id: string;
  status: MerchantOrderEventStatus;
  actor_type: 'user' | 'admin' | 'system';
  actor_id: string | null;
  note: string | null;
  created_at: CreatedAt;
}

export type ReturnStatus =
  | 'requested'
  | 'approved'
  | 'rejected'
  | 'received'
  | 'refund_pending'
  | 'refunded'
  | 'refund_failed';

export interface ReturnRequestsTable {
  id: Id;
  merchant_order_id: string;
  order_id: string;
  business_id: string;
  user_id: string;
  status: Generated<ReturnStatus>;
  reason: string;
  amount_fils: number;
  decision_reason: string | null;
  decided_by: string | null;
  decided_at: Timestamp | null;
  received_at: Timestamp | null;
  refund_id: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  faulty: Generated<boolean>;
}

export interface ReturnItemsTable {
  id: Id;
  return_request_id: string;
  order_item_id: string;
  qty: number;
  amount_fils: number;
}

export interface ReviewsTable {
  id: Id;
  user_id: string;
  business_id: string;
  target_type: 'product' | 'booking';
  order_item_id: string | null;
  product_id: string | null;
  booking_id: string | null;
  service_id: string | null;
  rating: number;
  body: string | null;
  status: Generated<'published' | 'hidden'>;
  hidden_reason: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface ReviewRepliesTable {
  id: Id;
  review_id: string;
  author_id: string;
  body: string;
  created_at: CreatedAt;
}

export interface ReviewReportsTable {
  id: Id;
  review_id: string;
  business_id: string;
  reported_by: string;
  reason: string;
  resolved_at: Timestamp | null;
  resolved_by: string | null;
  created_at: CreatedAt;
}

export type TicketStatus = 'open' | 'assigned' | 'awaiting_reply' | 'resolved' | 'reopened';
export type TicketType = 'order' | 'booking' | 'payment' | 'account' | 'other';

export interface SupportTicketsTable {
  id: Id;
  user_id: string;
  type: TicketType;
  order_id: string | null;
  booking_id: string | null;
  subject: string;
  status: Generated<TicketStatus>;
  assigned_admin_id: string | null;
  sla_due_at: Timestamp;
  last_message_at: Generated<Date>;
  resolved_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  priority: Generated<TicketPriority>;
  escalation: TicketEscalation | null;
  escalated_at: Timestamp | null;
  first_response_at: Timestamp | null;
}

export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TicketEscalation = 'payment' | 'security' | 'operations';

export interface TicketAttachmentsTable {
  id: Id;
  ticket_id: string;
  author_type: 'customer' | 'admin';
  author_id: string;
  object_key: string;
  file_name: string;
  content_type: 'application/pdf' | 'image/jpeg' | 'image/png';
  declared_size_bytes: number;
  size_bytes: number | null;
  sha256: string | null;
  status: Generated<'pending_upload' | 'clean' | 'infected' | 'rejected'>;
  rejection_reason: 'type_mismatch' | 'too_large' | 'empty' | 'malware' | null;
  upload_expires_at: Timestamp;
  uploaded_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface TicketMessagesTable {
  id: Id;
  ticket_id: string;
  author_type: 'customer' | 'admin';
  author_id: string;
  body: string;
  internal: Generated<boolean>;
  created_at: CreatedAt;
}

export interface NotificationTemplatesTable {
  id: Id;
  event_type: string;
  locale: 'en' | 'ar';
  version: number;
  title: string;
  body: string;
  created_by: string | null;
  created_at: CreatedAt;
}

export interface NotificationsTable {
  id: Id;
  user_id: string;
  outbox_id: string;
  event_type: string;
  title: string;
  body: string;
  /** English and Arabic text ({ en, ar }); null on rows stored before translations existed. */
  title_i18n: Json | null;
  body_i18n: Json | null;
  link: string | null;
  read_at: Timestamp | null;
  created_at: CreatedAt;
}

export interface NotificationDeliveriesTable {
  id: Id;
  outbox_id: string;
  user_id: string;
  channel: 'email' | 'sms' | 'push';
  sent_at: CreatedAt;
}

/** Emails sent per UTC day, split by priority (ADR-0031). */
export interface EmailUsageTable {
  day: string;
  essential: Generated<number>;
  other: Generated<number>;
  updated_at: Generated<Date>;
}

/** Fixed-window request counters when rate limits are kept in PostgreSQL (ADR-0033). */
export interface RateLimitCountersTable {
  key: string;
  count: number;
  reset_at: Date;
}

// Phase 16 (ADR-0042) ------------------------------------------------------------------------

export interface SavedVenuesTable {
  user_id: string;
  business_id: string;
  created_at: CreatedAt;
}

export type CampaignMode = 'shop' | 'services' | 'both';
export type CampaignStatus = 'draft' | 'active' | 'paused' | 'ended';

export interface CampaignsTable {
  id: Id;
  title: Localized;
  subtitle: Localized;
  mode: CampaignMode;
  emirate_codes: ColumnType<string[], string[] | undefined, string[]>;
  starts_at: Timestamp;
  ends_at: Timestamp;
  status: Generated<CampaignStatus>;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  /** Always null until platform-funded campaign budgets are approved (ADR-0045). */
  budget_fils: number | null;
}

export type PromoAppliesTo = 'products' | 'services' | 'both';
export type PromoDiscountType = 'percent' | 'fixed';
export type PromoStatus = 'active' | 'paused' | 'ended';

export interface PromoCodesTable {
  id: Id;
  business_id: string;
  code: string;
  applies_to: PromoAppliesTo;
  discount_type: PromoDiscountType;
  discount_value: number;
  max_discount_fils: number | null;
  min_subtotal_fils: Generated<number>;
  starts_at: Timestamp;
  ends_at: Timestamp;
  usage_limit: number | null;
  per_customer_limit: Generated<number>;
  status: Generated<PromoStatus>;
  campaign_id: string | null;
  admin_paused_reason: string | null;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  eligible_product_ids: ColumnType<string[], string[] | undefined, string[]>;
  eligible_service_ids: ColumnType<string[], string[] | undefined, string[]>;
  eligible_category_ids: ColumnType<string[], string[] | undefined, string[]>;
  first_purchase_only: Generated<boolean>;
  /** Always 'business' until platform-funded discounts are approved (ADR-0045). */
  funded_by: Generated<'business' | 'platform'>;
}

export interface PromoRedemptionsTable {
  id: Id;
  promo_code_id: string;
  user_id: string;
  merchant_order_id: string | null;
  booking_id: string | null;
  discount_fils: number;
  created_at: CreatedAt;
}

export interface BusinessClientNotesTable {
  business_id: string;
  user_id: string;
  note: Generated<string>;
  tags: ColumnType<string[], string[] | undefined, string[]>;
  updated_by: string;
  updated_at: UpdatedAt;
}

export interface BusinessSettingsTable {
  business_id: string;
  notify_new_order: Generated<boolean>;
  notify_new_booking: Generated<boolean>;
  notify_cancellation: Generated<boolean>;
  notify_review: Generated<boolean>;
  low_stock_threshold: Generated<number>;
  support_email: string | null;
  support_phone: string | null;
  updated_by: string;
  updated_at: UpdatedAt;
  notify_low_stock: Generated<boolean>;
}

/** Admin notification centre (ADR-0043). */
export interface AdminAlertsTable {
  id: Id;
  outbox_id: string;
  event_type: string;
  capability: string;
  title: ColumnType<{ en: string; ar: string }, string, string>;
  body: ColumnType<{ en: string; ar: string }, string, string>;
  link: string | null;
  created_at: CreatedAt;
}

export interface AdminAlertReadsTable {
  admin_id: string;
  alert_id: string;
  read_at: CreatedAt;
}

/** Featured products and businesses on the customer homes (ADR-0043). */
export interface FeaturedItemsTable {
  id: Id;
  kind: 'product' | 'business';
  mode: 'shop' | 'services';
  business_id: string;
  product_id: string | null;
  position: Generated<number>;
  starts_at: ColumnType<Date, Date | string | undefined, Date | string>;
  ends_at: Timestamp | null;
  created_by: string;
  created_at: CreatedAt;
}

/** Commission change notices for every rule scope (ADR-0045). Append-only. */
export interface CommissionNoticesTable {
  id: Id;
  fee_rule_id: string;
  business_id: string;
  mode: 'shop' | 'services';
  scope: 'platform' | 'category' | 'business';
  category_id: string | null;
  previous_bps: number | null;
  new_bps: number;
  effective_at: Timestamp;
  reason: string;
  created_at: CreatedAt;
}

export type PlatformSettingKey =
  | 'maintenance_mode'
  | 'user_registration'
  | 'business_registration'
  | 'new_orders'
  | 'new_bookings'
  | 'home_services'
  | 'promo_codes'
  | 'reviews'
  | 'personal_shopper'
  | 'luxury_gifting';

/** Maintenance mode and feature switches (ADR-0045). A missing row means the default. */
export interface PlatformSettingsTable {
  key: PlatformSettingKey;
  enabled: boolean;
  message: Localized | null;
  reason: string;
  updated_by: string;
  updated_at: ColumnType<Date, Date | string | undefined, Date | string>;
}

export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';
export type IncidentStatus = 'open' | 'contained' | 'resolved';

export interface SecurityIncidentsTable {
  id: Id;
  title: string;
  severity: IncidentSeverity;
  status: Generated<IncidentStatus>;
  summary: string;
  personal_data_involved: Generated<boolean>;
  detected_at: Timestamp;
  contained_at: Timestamp | null;
  resolved_at: Timestamp | null;
  owner_id: string | null;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface SecurityIncidentEventsTable {
  id: Id;
  incident_id: string;
  kind: 'created' | 'note' | 'status' | 'owner';
  note: string;
  created_by: string;
  created_at: CreatedAt;
}

export type RiskFlagKind =
  'payment_failures' | 'refund_velocity' | 'review_burst' | 'business_cancellations';

export interface RiskFlagsTable {
  id: Id;
  kind: RiskFlagKind;
  subject_type: 'user' | 'business';
  subject_id: string;
  details: ColumnType<Record<string, unknown>, string, string>;
  status: Generated<'open' | 'dismissed' | 'actioned'>;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: Timestamp | null;
  created_at: CreatedAt;
}

export interface ClientErrorReportsTable {
  id: Id;
  app: 'customer' | 'business' | 'admin';
  platform: 'ios' | 'android' | 'web';
  app_version: string;
  message: string;
  stack: string | null;
  route: string | null;
  user_id: string | null;
  created_at: CreatedAt;
}

/** The simulated payment provider's own books (ADR-0041). */
export interface SimulatedPspObjectsTable {
  id: string;
  kind: 'intent' | 'refund' | 'payout' | 'account';
  idempotency_key: string;
  status: string;
  intent_id: string | null;
  amount_fils: number | null;
  currency: string | null;
  client_secret: string | null;
  updated_at: ColumnType<Date, Date | string | undefined, Date | string>;
}

export interface SimulatedPspEventsTable {
  id: string;
  body: string;
  headers: ColumnType<Record<string, string>, string, string>;
  created_at: CreatedAt;
  next_attempt_at: ColumnType<Date, Date | string | undefined, Date | string>;
  attempts: Generated<number>;
  delivered_at: Timestamp | null;
  last_error: string | null;
}

export type PushPlatform = 'ios' | 'android' | 'web';

export interface PushDevicesTable {
  id: Id;
  user_id: string;
  token: string;
  platform: PushPlatform;
  created_at: CreatedAt;
  last_seen_at: Generated<Date>;
  revoked_at: Timestamp | null;
  revoke_reason: 'signed_out' | 'invalid' | 'replaced' | null;
}

export type ConsentPurpose = 'marketing_email' | 'marketing_sms' | 'marketing_push';
export type ConsentSource =
  'signup' | 'settings' | 'unsubscribe_link' | 'account_deletion' | 'migration';

export interface ConsentRecordsTable {
  id: Id;
  user_id: string;
  purpose: ConsentPurpose;
  granted: boolean;
  source: ConsentSource;
  locale: 'en' | 'ar';
  policy_version: string;
  request_id: string | null;
  created_at: CreatedAt;
}

export interface AccountDeletionRequestsTable {
  id: Id;
  user_id: string;
  status: Generated<'pending' | 'canceled' | 'completed'>;
  reason: string | null;
  requested_at: Timestamp;
  scheduled_for: Timestamp;
  canceled_at: Timestamp | null;
  completed_at: Timestamp | null;
  postponed_reason: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface BookingTravelEventsTable {
  id: Id;
  booking_id: string;
  business_id: string;
  status: 'on_the_way' | 'arrived';
  actor_user_id: string;
  occurred_at: CreatedAt;
}

export type LegalDocumentKindColumn =
  | 'customer_terms'
  | 'merchant_agreement'
  | 'privacy_policy'
  | 'returns_refunds'
  | 'appointment_cancellation'
  | 'home_services'
  | 'marketing_consent'
  | 'prohibited_items'
  | 'review_moderation'
  | 'merchant_licensing'
  | 'authenticity'
  | 'promotional_pricing';

export interface LegalDocumentsTable {
  id: Id;
  kind: LegalDocumentKindColumn;
  version: number;
  title: Localized;
  body: Localized;
  summary_of_changes: string | null;
  status: Generated<'draft' | 'published' | 'retired'>;
  effective_at: Timestamp | null;
  created_by: string | null;
  published_by: string | null;
  published_at: Timestamp | null;
  retired_at: Timestamp | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface LegalAcceptancesTable {
  id: Id;
  user_id: string;
  document_id: string;
  kind: LegalDocumentKindColumn;
  version: number;
  business_id: string | null;
  locale: 'en' | 'ar';
  source: 'sign_up' | 'reaccept' | 'merchant_onboarding';
  request_id: string | null;
  accepted_at: CreatedAt;
}

export interface EnvironmentMarkerTable {
  singleton: Generated<boolean>;
  environment: 'local' | 'test' | 'staging' | 'production';
  marked_at: Generated<Timestamp>;
}

// Subscription monetization catalogue (migration 0032; ADR-0049).
export type BillingStatus = 'live' | 'coming_soon' | 'disabled';
export type BillingGroup =
  'core' | 'limits' | 'advertising' | 'intelligence' | 'loyalty' | 'management' | 'shopper';

export interface BillingFeaturesTable {
  key: string;
  feature_group: BillingGroup;
  kind: 'access' | 'quantity';
  generative_ai: Generated<boolean>;
  status: Generated<BillingStatus>;
  name_en: string;
  name_ar: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface BillingProductsTable {
  key: string;
  kind: 'plan' | 'addon' | 'bundle' | 'credit_pack';
  audience: Generated<'business' | 'shopper'>;
  product_group: BillingGroup;
  status: Generated<BillingStatus>;
  modes: Generated<FinanceMode[]>;
  name_en: string;
  name_ar: string;
  sort_order: Generated<number>;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface BillingProductFeaturesTable {
  product_key: string;
  feature_key: string;
  limit_value: number | null;
  limit_period: 'month' | 'lifetime' | null;
}

export interface BillingBundleComponentsTable {
  bundle_key: string;
  component_key: string;
}

export interface BillingPricesTable {
  id: Id;
  product_key: string;
  billing_interval: 'month' | 'year' | 'week' | 'campaign' | 'one_time';
  unit: Generated<'business' | 'seat' | 'branch' | 'area' | 'city'>;
  amount_fils: number;
  from_price: Generated<boolean>;
  effective_at: Timestamp;
  reason: string;
  created_by: string | null;
  created_at: CreatedAt;
}

/** Personal shopper and luxury gifting (migration 0038, ADR-0049 section 7). */
export type PartnerStatus = 'submitted' | 'approved' | 'rejected' | 'suspended';

export interface ShopperProfilesTable {
  business_id: string;
  emirates: string[];
  specialties: ColumnType<string[], string[] | undefined, string[]>;
  bio: Localized;
  status: PartnerStatus;
  submitted_at: Generated<Date>;
  reviewed_at: Timestamp | null;
  reviewed_by: string | null;
  review_reason: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface GiftPartnersTable {
  business_id: string;
  note: Localized;
  status: PartnerStatus;
  submitted_at: Generated<Date>;
  reviewed_at: Timestamp | null;
  reviewed_by: string | null;
  review_reason: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface ShoppingRequestsTable {
  id: Id;
  user_id: string;
  kind: 'shopping' | 'gift';
  emirate_code: string;
  title: string;
  details: string;
  budget_fils: number;
  needed_by: ColumnType<Date | null, string | null | undefined, string | null>;
  gift_message: string | null;
  status: Generated<'open' | 'accepted' | 'canceled' | 'expired'>;
  accepted_quote_id: string | null;
  expires_at: Timestamp;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  canceled_at: Timestamp | null;
}

export interface ShoppingQuotesTable {
  id: Id;
  request_id: string;
  shopper_business_id: string;
  florist_business_id: string | null;
  goods_fils: number;
  labour_fils: number;
  arrangement_fils: Generated<number>;
  delivery_fils: Generated<number>;
  fee_bps: number;
  fee_fils: number;
  arrangement_commission_bps: number;
  arrangement_commission_fils: number;
  labour_commission_bps: number;
  labour_commission_fils: number;
  total_fils: number;
  note: string | null;
  valid_until: Timestamp;
  status: Generated<'submitted' | 'accepted' | 'declined' | 'withdrawn' | 'expired'>;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

export interface ShoppingEventsTable {
  id: Id;
  request_id: string;
  kind:
    | 'requested'
    | 'quoted'
    | 'quote_withdrawn'
    | 'quote_declined'
    | 'accepted'
    | 'canceled'
    | 'expired';
  actor_type: 'customer' | 'business_user' | 'admin' | 'system';
  actor_id: string | null;
  quote_id: string | null;
  note: string | null;
  created_at: CreatedAt;
}

export interface Database {
  environment_marker: EnvironmentMarkerTable;
  emirates: EmiratesTable;
  users: UsersTable;
  verification_challenges: VerificationChallengesTable;
  sessions: SessionsTable;
  addresses: AddressesTable;
  businesses: BusinessesTable;
  memberships: MembershipsTable;
  business_modes: BusinessModesTable;
  admin_accounts: AdminAccountsTable;
  admin_roles: AdminRolesTable;
  admin_sessions: AdminSessionsTable;
  audit_logs: AuditLogsTable;
  outbox: OutboxTable;
  verification_documents: VerificationDocumentsTable;
  media: MediaTable;
  storefronts: StorefrontsTable;
  categories: CategoriesTable;
  brands: BrandsTable;
  tax_rates: TaxRatesTable;
  products: ProductsTable;
  product_media: ProductMediaTable;
  variants: VariantsTable;
  stock_movements: StockMovementsTable;
  delivery_zones: DeliveryZonesTable;
  carts: CartsTable;
  cart_items: CartItemsTable;
  quotes: QuotesTable;
  orders: OrdersTable;
  merchant_orders: MerchantOrdersTable;
  order_items: OrderItemsTable;
  reservations: ReservationsTable;
  payments: PaymentsTable;
  refunds: RefundsTable;
  webhook_events: WebhookEventsTable;
  idempotency_keys: IdempotencyKeysTable;
  branches: BranchesTable;
  branch_hours: BranchHoursTable;
  branch_closures: BranchClosuresTable;
  services: ServicesTable;
  branch_services: BranchServicesTable;
  staff: StaffTable;
  staff_branches: StaffBranchesTable;
  staff_services: StaffServicesTable;
  shifts: ShiftsTable;
  schedule_blocks: ScheduleBlocksTable;
  bookings: BookingsTable;
  fee_rules: FeeRulesTable;
  billing_features: BillingFeaturesTable;
  billing_products: BillingProductsTable;
  billing_product_features: BillingProductFeaturesTable;
  billing_bundle_components: BillingBundleComponentsTable;
  billing_prices: BillingPricesTable;
  service_fee_rules: ServiceFeeRulesTable;
  business_pricing_models: BusinessPricingModelsTable;
  business_subscriptions: BusinessSubscriptionsTable;
  billing_invoices: BillingInvoicesTable;
  billing_invoice_lines: BillingInvoiceLinesTable;
  billing_bank_transfers: BillingBankTransfersTable;
  billing_refunds: BillingRefundsTable;
  subscription_events: SubscriptionEventsTable;
  subscription_items: SubscriptionItemsTable;
  ad_placements: AdPlacementsTable;
  ad_bookings: AdBookingsTable;
  ad_daily_stats: AdDailyStatsTable;
  shopper_profiles: ShopperProfilesTable;
  gift_partners: GiftPartnersTable;
  shopping_requests: ShoppingRequestsTable;
  shopping_quotes: ShoppingQuotesTable;
  shopping_events: ShoppingEventsTable;
  subscription_notices: SubscriptionNoticesTable;
  finance_settings: FinanceSettingsTable;
  payouts: PayoutsTable;
  merchant_earnings: MerchantEarningsTable;
  ledger_transactions: LedgerTransactionsTable;
  business_invitations: BusinessInvitationsTable;
  ledger_entries: LedgerEntriesTable;
  refund_requests: RefundRequestsTable;
  disputes: DisputesTable;
  payout_holds: PayoutHoldsTable;
  reconciliation_runs: ReconciliationRunsTable;
  reconciliation_items: ReconciliationItemsTable;
  merchant_order_events: MerchantOrderEventsTable;
  return_requests: ReturnRequestsTable;
  return_items: ReturnItemsTable;
  reviews: ReviewsTable;
  review_replies: ReviewRepliesTable;
  review_reports: ReviewReportsTable;
  support_tickets: SupportTicketsTable;
  ticket_messages: TicketMessagesTable;
  ticket_attachments: TicketAttachmentsTable;
  notification_templates: NotificationTemplatesTable;
  notifications: NotificationsTable;
  notification_deliveries: NotificationDeliveriesTable;
  email_usage: EmailUsageTable;
  rate_limit_counters: RateLimitCountersTable;
  simulated_psp_objects: SimulatedPspObjectsTable;
  simulated_psp_events: SimulatedPspEventsTable;
  saved_venues: SavedVenuesTable;
  campaigns: CampaignsTable;
  promo_codes: PromoCodesTable;
  promo_redemptions: PromoRedemptionsTable;
  admin_alerts: AdminAlertsTable;
  admin_alert_reads: AdminAlertReadsTable;
  featured_items: FeaturedItemsTable;
  commission_notices: CommissionNoticesTable;
  platform_settings: PlatformSettingsTable;
  security_incidents: SecurityIncidentsTable;
  security_incident_events: SecurityIncidentEventsTable;
  risk_flags: RiskFlagsTable;
  client_error_reports: ClientErrorReportsTable;
  business_client_notes: BusinessClientNotesTable;
  business_settings: BusinessSettingsTable;
  pilot_promotions: PilotPromotionsTable;
  push_devices: PushDevicesTable;
  consent_records: ConsentRecordsTable;
  account_deletion_requests: AccountDeletionRequestsTable;
  document_sequences: DocumentSequencesTable;
  tax_documents: TaxDocumentsTable;
  payout_runs: PayoutRunsTable;
  cron_ticks: CronTicksTable;
  home_service_profiles: HomeServiceProfilesTable;
  home_service_areas: HomeServiceAreasTable;
  wishlist_items: WishlistItemsTable;
  stock_alerts: StockAlertsTable;
  service_addons: ServiceAddonsTable;
  portfolio_items: PortfolioItemsTable;
  booking_waitlist: BookingWaitlistTable;
  booking_travel_events: BookingTravelEventsTable;
  legal_documents: LegalDocumentsTable;
  legal_acceptances: LegalAcceptancesTable;
}

/** Every column of every table, used by the drift test. Keep in the same order as above. */
export const SCHEMA_COLUMNS: { [T in keyof Database]: readonly (keyof Database[T] & string)[] } = {
  environment_marker: ['singleton', 'environment', 'marked_at'],
  emirates: ['id', 'code', 'name', 'enabled', 'sort_order', 'created_at', 'updated_at'],
  users: [
    'id',
    'email',
    'email_verified_at',
    'phone',
    'phone_verified_at',
    'password_hash',
    'status',
    'display_name',
    'locale',
    'emirate_code',
    'preferred_mode',
    'terms_version',
    'terms_accepted_at',
    'created_at',
    'updated_at',
    'marketing_email',
    'marketing_sms',
    'marketing_push',
    'notify_email',
    'notify_sms',
    'notify_push',
    'deleted_at',
    'is_demo',
    'restricted_reason',
    'restricted_at',
    'muted_notification_types',
    'mfa_secret_enc',
    'mfa_pending_secret_enc',
    'mfa_enabled_at',
    'mfa_last_step',
  ],
  verification_challenges: [
    'id',
    'user_id',
    'purpose',
    'channel',
    'destination',
    'code_hash',
    'expires_at',
    'resend_available_at',
    'send_count',
    'attempts',
    'max_attempts',
    'consumed_at',
    'created_at',
    'updated_at',
  ],
  sessions: [
    'id',
    'user_id',
    'refresh_hash',
    'generation',
    'expires_at',
    'absolute_expires_at',
    'last_used_at',
    'revoked_at',
    'revoke_reason',
    'user_agent',
    'created_at',
    'updated_at',
  ],
  addresses: [
    'id',
    'user_id',
    'label',
    'emirate_code',
    'area',
    'street',
    'building',
    'unit',
    'directions',
    'latitude',
    'longitude',
    'is_default',
    'archived_at',
    'created_at',
    'updated_at',
  ],
  businesses: [
    'id',
    'display_name',
    'status',
    'legal_name',
    'license_expiry',
    'tax_id',
    'psp_account_ref',
    'created_by',
    'created_at',
    'updated_at',
    'trade_license_number',
    'license_authority',
    'tax_registered',
    'address_emirate_code',
    'address_area',
    'address_street',
    'address_building',
    'address_unit',
    'agreement_version',
    'agreement_accepted_at',
    'agreement_accepted_by',
    'submitted_at',
    'reviewed_at',
    'reviewed_by',
    'review_reason',
    'suspended_at',
    'suspension_reason',
    'version',
    'return_window_days',
    'return_policy_note',
    'psp_account_id',
    'psp_account_provider',
    'psp_details_submitted',
    'psp_payouts_enabled',
    'psp_account_updated_at',
    'is_demo',
  ],
  memberships: [
    'id',
    'business_id',
    'user_id',
    'permissions',
    'status',
    'invited_by',
    'accepted_at',
    'removed_at',
    'created_at',
    'updated_at',
  ],
  business_modes: [
    'id',
    'business_id',
    'mode',
    'status',
    'activated_by',
    'created_at',
    'updated_at',
    'submitted_at',
    'reviewed_at',
    'review_reason',
  ],
  admin_accounts: [
    'id',
    'email',
    'display_name',
    'password_hash',
    'status',
    'mfa_secret_enc',
    'mfa_enabled_at',
    'mfa_last_step',
    'invite_token_hash',
    'invite_expires_at',
    'invited_by',
    'created_at',
    'updated_at',
    'muted_alert_types',
  ],
  admin_roles: ['id', 'admin_id', 'role', 'granted_by', 'created_at'],
  admin_sessions: [
    'id',
    'admin_id',
    'refresh_hash',
    'generation',
    'expires_at',
    'absolute_expires_at',
    'last_used_at',
    'revoked_at',
    'revoke_reason',
    'user_agent',
    'created_at',
    'updated_at',
  ],
  audit_logs: [
    'id',
    'actor_type',
    'actor_id',
    'action',
    'target_type',
    'target_id',
    'business_id',
    'reason',
    'redacted_diff',
    'request_id',
    'created_at',
  ],
  outbox: [
    'id',
    'event_type',
    'payload',
    'status',
    'attempts',
    'available_at',
    'last_error',
    'created_at',
    'updated_at',
  ],
  verification_documents: [
    'id',
    'business_id',
    'kind',
    'object_key',
    'file_name',
    'content_type',
    'declared_size_bytes',
    'size_bytes',
    'sha256',
    'status',
    'rejection_reason',
    'upload_expires_at',
    'uploaded_at',
    'uploaded_by',
    'archived_at',
    'created_at',
    'updated_at',
  ],
  media: [
    'id',
    'business_id',
    'purpose',
    'object_key',
    'content_type',
    'declared_size_bytes',
    'size_bytes',
    'width',
    'height',
    'status',
    'rejection_reason',
    'upload_expires_at',
    'uploaded_at',
    'created_by',
    'created_at',
    'updated_at',
  ],
  storefronts: [
    'id',
    'business_id',
    'name',
    'description',
    'logo_media_id',
    'banner_media_id',
    'live_name',
    'live_description',
    'live_logo_media_id',
    'live_banner_media_id',
    'published_at',
    'changes_submitted_at',
    'changes_review_reason',
    'created_at',
    'updated_at',
  ],
  categories: [
    'id',
    'parent_id',
    'mode',
    'slug',
    'name',
    'depth',
    'sort_order',
    'status',
    'created_at',
    'updated_at',
    'enabled',
    'returnable',
  ],
  brands: ['id', 'slug', 'name', 'status', 'created_by', 'created_at', 'updated_at'],
  tax_rates: ['id', 'tax_class', 'rate_bps', 'effective_at', 'created_at'],
  products: [
    'id',
    'business_id',
    'mode',
    'category_id',
    'brand_id',
    'title',
    'description',
    'details',
    'return_eligible',
    'status',
    'live_title',
    'live_description',
    'live_details',
    'live_category_id',
    'live_brand_id',
    'live_return_eligible',
    'live_media_ids',
    'published_at',
    'submitted_at',
    'changes_submitted_at',
    'reviewed_at',
    'reviewed_by',
    'review_reason',
    'suspension_reason',
    'archived_at',
    'version',
    'created_by',
    'created_at',
    'updated_at',
  ],
  product_media: ['product_id', 'business_id', 'media_id', 'sort_order', 'created_at'],
  variants: [
    'id',
    'product_id',
    'business_id',
    'sku',
    'name',
    'barcode',
    'price_fils',
    'tax_class',
    'stock_on_hand',
    'stock_reserved',
    'low_stock_threshold',
    'weight_grams',
    'sort_order',
    'status',
    'created_at',
    'updated_at',

    'compare_at_fils',
    'low_stock_alerted_at',
  ],
  stock_movements: [
    'id',
    'variant_id',
    'business_id',
    'delta',
    'reason',
    'note',
    'order_id',
    'actor_type',
    'actor_id',
    'on_hand_after',
    'created_at',
  ],
  delivery_zones: [
    'id',
    'business_id',
    'emirate_code',
    'fee_fils',
    'free_over_fils',
    'min_days',
    'max_days',
    'created_at',
    'updated_at',
    'method',
  ],
  carts: ['id', 'user_id', 'guest_token_hash', 'status', 'merged_into', 'created_at', 'updated_at'],
  cart_items: ['id', 'cart_id', 'variant_id', 'qty', 'price_seen_fils', 'created_at', 'updated_at'],
  quotes: [
    'id',
    'user_id',
    'cart_id',
    'address_id',
    'address_snapshot',
    'breakdown',
    'subtotal_fils',
    'delivery_fils',
    'discount_fils',
    'tax_fils',
    'total_fils',
    'currency',
    'expires_at',
    'created_at',
    'service_fee_fils',
    'service_fee_vat_fils',
  ],
  orders: [
    'id',
    'user_id',
    'quote_id',
    'cart_id',
    'status',
    'subtotal_fils',
    'delivery_fils',
    'discount_fils',
    'tax_fils',
    'total_fils',
    'currency',
    'address_snapshot',
    'payment_expires_at',
    'paid_at',
    'failed_at',
    'expired_at',
    'created_at',
    'updated_at',
    'service_fee_fils',
    'service_fee_vat_fils',
  ],
  merchant_orders: [
    'id',
    'order_id',
    'business_id',
    'status',
    'cancel_reason',
    'subtotal_fils',
    'delivery_fils',
    'discount_fils',
    'tax_fils',
    'total_fils',
    'delivery_snapshot',
    'created_at',
    'updated_at',
    'delivered_at',
    'processing_at',
    'shipped_at',
    'canceled_at',
    'carrier',
    'tracking_number',
    'tracking_url',
    'return_window_days',
    'delivery_partner',
    'pricing_model',
    'plan_key',
    'service_fee_fils',
    'service_fee_vat_bps',
    'service_fee_vat_fils',
  ],
  order_items: [
    'id',
    'order_id',
    'merchant_order_id',
    'business_id',
    'product_id',
    'variant_id',
    'qty',
    'unit_price_fils',
    'line_total_fils',
    'discount_fils',
    'tax_class',
    'tax_rate_bps',
    'tax_fils',
    'snapshot',
    'created_at',
    'returnable',
    'service_fee_rule_id',
    'service_fee_bps',
    'service_fee_base_fils',
    'service_fee_fils',
  ],
  reservations: [
    'id',
    'order_id',
    'variant_id',
    'business_id',
    'qty',
    'expires_at',
    'status',
    'released_reason',
    'created_at',
    'updated_at',
  ],
  payments: [
    'id',
    'target_type',
    'order_id',
    'provider',
    'provider_intent_id',
    'idempotency_key',
    'amount_fils',
    'currency',
    'status',
    'client_secret',
    'failure_code',
    'needs_attention',
    'succeeded_at',
    'created_at',
    'updated_at',
    'booking_id',
    'reconciled_at',
  ],
  refunds: [
    'id',
    'payment_id',
    'amount_fils',
    'reason',
    'status',
    'provider_ref',
    'failure_code',
    'created_at',
    'updated_at',
    'merchant_order_id',
    'refund_request_id',
    'return_request_id',
    'non_commissionable_fils',
    'service_fee_fils',
    'service_fee_vat_fils',
  ],
  webhook_events: [
    'id',
    'provider',
    'event_id',
    'event_type',
    'payload_hash',
    'outcome',
    'received_at',
  ],
  idempotency_keys: [
    'id',
    'actor_type',
    'actor_id',
    'route',
    'key',
    'request_hash',
    'status',
    'response_status',
    'response_body',
    'created_at',
    'updated_at',
  ],
  branches: [
    'id',
    'business_id',
    'name',
    'emirate_code',
    'area',
    'street',
    'building',
    'latitude',
    'longitude',
    'timezone',
    'status',
    'created_at',
    'updated_at',
  ],
  branch_hours: ['branch_id', 'weekday', 'opens_at', 'closes_at'],
  branch_closures: [
    'id',
    'branch_id',
    'starts_at',
    'ends_at',
    'reason',
    'created_by',
    'created_at',
  ],
  services: [
    'id',
    'business_id',
    'mode',
    'category_id',
    'title',
    'description',
    'price_fils',
    'tax_class',
    'duration_min',
    'buffer_before_min',
    'buffer_after_min',
    'cancel_cutoff_hours',
    'late_cancel_refund_bps',
    'status',
    'suspension_reason',
    'version',
    'created_by',
    'created_at',
    'updated_at',
    'location_mode',
    'no_show_refund_bps',
  ],
  branch_services: ['branch_id', 'service_id', 'business_id'],
  staff: [
    'id',
    'business_id',
    'membership_id',
    'display_name',
    'status',
    'created_at',
    'updated_at',
    'bio',
  ],
  staff_branches: ['staff_id', 'branch_id', 'business_id'],
  staff_services: ['staff_id', 'service_id', 'business_id'],
  shifts: [
    'id',
    'staff_id',
    'branch_id',
    'business_id',
    'weekday',
    'starts_at',
    'ends_at',
    'created_at',
  ],
  schedule_blocks: [
    'id',
    'staff_id',
    'business_id',
    'starts_at',
    'ends_at',
    'kind',
    'reason',
    'created_by',
    'created_at',
  ],
  bookings: [
    'id',
    'user_id',
    'business_id',
    'branch_id',
    'service_id',
    'staff_id',
    'start_at',
    'end_at',
    'occupied_start',
    'occupied_end',
    'status',
    'hold_expires_at',
    'source',
    'payment_mode',
    'price_fils',
    'tax_fils',
    'currency',
    'snapshot',
    'policy_snapshot',
    'customer_name',
    'customer_phone',
    'note',
    'canceled_by',
    'cancel_reason',
    'refund_fils',
    'created_by',
    'confirmed_at',
    'checked_in_at',
    'completed_at',
    'canceled_at',
    'no_show_at',
    'expired_at',
    'rescheduled_count',
    'version',
    'created_at',
    'updated_at',
    'location_type',
    'home_address',
    'travel_fee_fils',
    'travel_buffer_min',
    'addons',
    'addons_fils',
    'reminder_sent_at',
    'travel_status',
    'discount_fils',
    'pricing_model',
    'plan_key',
    'service_fee_rule_id',
    'service_fee_bps',
    'service_fee_base_fils',
    'service_fee_fils',
    'service_fee_vat_bps',
    'service_fee_vat_fils',
  ],
  billing_features: [
    'key',
    'feature_group',
    'kind',
    'generative_ai',
    'status',
    'name_en',
    'name_ar',
    'created_at',
    'updated_at',
  ],
  billing_products: [
    'key',
    'kind',
    'audience',
    'product_group',
    'status',
    'modes',
    'name_en',
    'name_ar',
    'sort_order',
    'created_at',
    'updated_at',
  ],
  billing_product_features: ['product_key', 'feature_key', 'limit_value', 'limit_period'],
  billing_bundle_components: ['bundle_key', 'component_key'],
  billing_prices: [
    'id',
    'product_key',
    'billing_interval',
    'unit',
    'amount_fils',
    'from_price',
    'effective_at',
    'reason',
    'created_by',
    'created_at',
  ],
  service_fee_rules: [
    'id',
    'mode',
    'plan_key',
    'business_id',
    'category_id',
    'emirate',
    'fee_bps',
    'effective_at',
    'reason',
    'created_by',
    'created_at',
  ],
  business_pricing_models: [
    'id',
    'business_id',
    'model',
    'plan_key',
    'effective_at',
    'reason',
    'created_by',
    'created_at',
  ],
  business_subscriptions: [
    'id',
    'business_id',
    'plan_key',
    'billing_interval',
    'status',
    'current_period_start',
    'current_period_end',
    'period_paid_fils',
    'cancel_at_period_end',
    'next_plan_key',
    'next_interval',
    'past_due_since',
    'grace_ends_at',
    'founding_offer',
    'started_at',
    'ended_at',
    'created_at',
    'updated_at',
  ],
  billing_invoices: [
    'id',
    'number',
    'business_id',
    'subscription_id',
    'kind',
    'status',
    'plan_key',
    'billing_interval',
    'price_id',
    'period_start',
    'period_end',
    'subtotal_fils',
    'credit_fils',
    'net_fils',
    'vat_bps',
    'vat_fils',
    'total_fils',
    'refunded_fils',
    'currency',
    'draft',
    'due_at',
    'issued_at',
    'paid_at',
    'paid_via',
    'voided_at',
    'void_reason',
    'provider',
    'provider_intent_id',
    'released_fils',
    'created_at',
    'updated_at',
  ],
  billing_invoice_lines: [
    'id',
    'invoice_id',
    'line_no',
    'kind',
    'product_key',
    'description_en',
    'description_ar',
    'quantity',
    'amount_fils',
  ],
  billing_bank_transfers: [
    'id',
    'invoice_id',
    'amount_fils',
    'bank_reference',
    'received_on',
    'status',
    'recorded_by',
    'recorded_at',
    'decided_by',
    'decided_at',
    'decision_note',
  ],
  billing_refunds: [
    'id',
    'number',
    'invoice_id',
    'business_id',
    'net_fils',
    'vat_fils',
    'amount_fils',
    'method',
    'status',
    'provider_ref',
    'bank_reference',
    'reason',
    'created_at',
    'settled_at',
    'settled_by',
  ],
  subscription_events: [
    'id',
    'subscription_id',
    'business_id',
    'kind',
    'from_status',
    'to_status',
    'plan_key',
    'billing_interval',
    'invoice_id',
    'actor_type',
    'actor_id',
    'reason',
    'occurred_at',
    'created_at',
    'product_key',
    'quantity',
  ],
  ad_placements: [
    'key',
    'product_key',
    'unit',
    'target',
    'scope',
    'capacity',
    'max_units',
    'updated_at',
  ],
  ad_bookings: [
    'id',
    'business_id',
    'subscription_id',
    'placement',
    'product_id',
    'service_id',
    'category_id',
    'emirate_code',
    'starts_at',
    'ends_at',
    'units',
    'unit_price_fils',
    'amount_fils',
    'invoice_id',
    'status',
    'released_at',
    'created_by',
    'created_at',
    'updated_at',
    'canceled_at',
    'cancel_reason',
    'banner',
    'review_status',
    'reviewed_by',
    'reviewed_at',
    'review_reason',
  ],
  ad_daily_stats: ['booking_id', 'day', 'impressions', 'clicks'],
  shopper_profiles: [
    'business_id',
    'emirates',
    'specialties',
    'bio',
    'status',
    'submitted_at',
    'reviewed_at',
    'reviewed_by',
    'review_reason',
    'created_at',
    'updated_at',
  ],
  gift_partners: [
    'business_id',
    'note',
    'status',
    'submitted_at',
    'reviewed_at',
    'reviewed_by',
    'review_reason',
    'created_at',
    'updated_at',
  ],
  shopping_requests: [
    'id',
    'user_id',
    'kind',
    'emirate_code',
    'title',
    'details',
    'budget_fils',
    'needed_by',
    'gift_message',
    'status',
    'accepted_quote_id',
    'expires_at',
    'created_at',
    'updated_at',
    'canceled_at',
  ],
  shopping_quotes: [
    'id',
    'request_id',
    'shopper_business_id',
    'florist_business_id',
    'goods_fils',
    'labour_fils',
    'arrangement_fils',
    'delivery_fils',
    'fee_bps',
    'fee_fils',
    'arrangement_commission_bps',
    'arrangement_commission_fils',
    'labour_commission_bps',
    'labour_commission_fils',
    'total_fils',
    'note',
    'valid_until',
    'status',
    'created_by',
    'created_at',
    'updated_at',
  ],
  shopping_events: [
    'id',
    'request_id',
    'kind',
    'actor_type',
    'actor_id',
    'quote_id',
    'note',
    'created_at',
  ],
  subscription_items: [
    'id',
    'subscription_id',
    'business_id',
    'product_key',
    'status',
    'quantity',
    'next_quantity',
    'started_at',
    'ended_at',
    'created_at',
    'updated_at',
  ],
  subscription_notices: ['subscription_id', 'notice_key', 'sent_at'],
  fee_rules: [
    'id',
    'mode',
    'business_id',
    'commission_bps',
    'effective_at',
    'reason',
    'created_by',
    'created_at',
    'category_id',
  ],
  finance_settings: ['id', 'key', 'value', 'effective_at', 'reason', 'created_by', 'created_at'],
  payouts: [
    'id',
    'business_id',
    'amount_fils',
    'currency',
    'status',
    'provider',
    'provider_ref',
    'failure_code',
    'needs_attention',
    'created_by',
    'paid_at',
    'failed_at',
    'created_at',
    'updated_at',
  ],
  merchant_earnings: [
    'id',
    'business_id',
    'source_type',
    'merchant_order_id',
    'booking_id',
    'payment_id',
    'mode',
    'gross_fils',
    'commission_base_fils',
    'commission_bps',
    'fee_rule_id',
    'commission_fils',
    'refunded_fils',
    'commission_refunded_fils',
    'status',
    'eligible_at',
    'payout_id',
    'created_at',
    'updated_at',
    'commission_vat_bps',
    'commission_vat_fils',
    'commission_vat_refunded_fils',
    'commission_detail',
    'non_commissionable_fils',
    'non_commissionable_refunded_fils',
    'pilot_promotion_id',
    'processing_fee_fils',
    'processing_fee_bearer',
    'merchant_fee_fils',
    'pricing_model',
    'service_fee_base_fils',
    'service_fee_fils',
    'service_fee_vat_bps',
    'service_fee_vat_fils',
    'service_fee_refunded_fils',
    'service_fee_vat_refunded_fils',
    'service_fee_processing_fils',
    'service_fee_detail',
  ],
  pilot_promotions: [
    'id',
    'business_id',
    'starts_at',
    'ends_at',
    'founder_approval',
    'created_by',
    'created_at',
    'cancelled_at',
    'cancelled_by',
    'cancel_reason',
    'notified_7d_at',
    'notified_1d_at',
  ],
  business_invitations: [
    'id',
    'business_id',
    'token_hash',
    'contact_kind',
    'contact',
    'permissions',
    'invited_by',
    'expires_at',
    'accepted_by',
    'accepted_at',
    'revoked_at',
    'created_at',
  ],
  ledger_transactions: [
    'id',
    'kind',
    'source_type',
    'source_id',
    'business_id',
    'memo',
    'occurred_at',
    'created_at',
  ],
  ledger_entries: [
    'id',
    'transaction_id',
    'account',
    'business_id',
    'debit_fils',
    'credit_fils',
    'currency',
    'created_at',
  ],
  refund_requests: [
    'id',
    'payment_id',
    'merchant_order_id',
    'amount_fils',
    'reason',
    'threshold_fils',
    'needs_second_approval',
    'status',
    'requested_by',
    'decided_by',
    'decision_note',
    'decided_at',
    'created_at',
    'updated_at',
  ],
  disputes: [
    'id',
    'earning_id',
    'business_id',
    'amount_fils',
    'status',
    'reason',
    'resolution_note',
    'opened_by',
    'resolved_by',
    'resolved_at',
    'created_at',
    'updated_at',
  ],
  payout_holds: [
    'id',
    'business_id',
    'reason',
    'placed_by',
    'released_by',
    'released_at',
    'created_at',
  ],
  reconciliation_runs: [
    'id',
    'provider',
    'period_start',
    'period_end',
    'status',
    'checked_count',
    'recovered_count',
    'mismatch_count',
    'started_by',
    'started_at',
    'finished_at',
    'failure',
  ],
  reconciliation_items: [
    'id',
    'run_id',
    'kind',
    'object_type',
    'provider_ref',
    'payment_id',
    'refund_id',
    'payout_id',
    'local_amount_fils',
    'provider_amount_fils',
    'local_status',
    'provider_status',
    'resolved_at',
    'resolved_by',
    'resolution_note',
    'created_at',
  ],
  merchant_order_events: [
    'id',
    'merchant_order_id',
    'status',
    'actor_type',
    'actor_id',
    'note',
    'created_at',
  ],
  return_requests: [
    'id',
    'merchant_order_id',
    'order_id',
    'business_id',
    'user_id',
    'status',
    'reason',
    'amount_fils',
    'decision_reason',
    'decided_by',
    'decided_at',
    'received_at',
    'refund_id',
    'created_at',
    'updated_at',
    'faulty',
  ],
  return_items: ['id', 'return_request_id', 'order_item_id', 'qty', 'amount_fils'],
  reviews: [
    'id',
    'user_id',
    'business_id',
    'target_type',
    'order_item_id',
    'product_id',
    'booking_id',
    'service_id',
    'rating',
    'body',
    'status',
    'hidden_reason',
    'created_at',
    'updated_at',
  ],
  review_replies: ['id', 'review_id', 'author_id', 'body', 'created_at'],
  review_reports: [
    'id',
    'review_id',
    'business_id',
    'reported_by',
    'reason',
    'resolved_at',
    'resolved_by',
    'created_at',
  ],
  support_tickets: [
    'id',
    'user_id',
    'type',
    'order_id',
    'booking_id',
    'subject',
    'status',
    'assigned_admin_id',
    'sla_due_at',
    'last_message_at',
    'resolved_at',
    'created_at',
    'updated_at',
    'priority',
    'escalation',
    'escalated_at',
    'first_response_at',
  ],
  ticket_attachments: [
    'id',
    'ticket_id',
    'author_type',
    'author_id',
    'object_key',
    'file_name',
    'content_type',
    'declared_size_bytes',
    'size_bytes',
    'sha256',
    'status',
    'rejection_reason',
    'upload_expires_at',
    'uploaded_at',
    'created_at',
    'updated_at',
  ],
  ticket_messages: [
    'id',
    'ticket_id',
    'author_type',
    'author_id',
    'body',
    'internal',
    'created_at',
  ],
  notification_templates: [
    'id',
    'event_type',
    'locale',
    'version',
    'title',
    'body',
    'created_by',
    'created_at',
  ],
  notifications: [
    'id',
    'user_id',
    'outbox_id',
    'event_type',
    'title',
    'body',
    'link',
    'read_at',
    'created_at',
    'title_i18n',
    'body_i18n',
  ],
  notification_deliveries: ['id', 'outbox_id', 'user_id', 'channel', 'sent_at'],
  email_usage: ['day', 'essential', 'other', 'updated_at'],
  rate_limit_counters: ['key', 'count', 'reset_at'],
  simulated_psp_objects: [
    'id',
    'kind',
    'idempotency_key',
    'status',
    'intent_id',
    'amount_fils',
    'currency',
    'client_secret',
    'updated_at',
  ],
  saved_venues: ['user_id', 'business_id', 'created_at'],
  campaigns: [
    'id',
    'title',
    'subtitle',
    'mode',
    'emirate_codes',
    'starts_at',
    'ends_at',
    'status',
    'created_by',
    'created_at',
    'updated_at',
    'budget_fils',
  ],
  promo_codes: [
    'id',
    'business_id',
    'code',
    'applies_to',
    'discount_type',
    'discount_value',
    'max_discount_fils',
    'min_subtotal_fils',
    'starts_at',
    'ends_at',
    'usage_limit',
    'per_customer_limit',
    'status',
    'campaign_id',
    'admin_paused_reason',
    'created_by',
    'created_at',
    'updated_at',
    'eligible_product_ids',
    'eligible_service_ids',
    'eligible_category_ids',
    'first_purchase_only',
    'funded_by',
  ],
  admin_alerts: [
    'id',
    'outbox_id',
    'event_type',
    'capability',
    'title',
    'body',
    'link',
    'created_at',
  ],
  admin_alert_reads: ['admin_id', 'alert_id', 'read_at'],
  featured_items: [
    'id',
    'kind',
    'mode',
    'business_id',
    'product_id',
    'position',
    'starts_at',
    'ends_at',
    'created_by',
    'created_at',
  ],
  commission_notices: [
    'id',
    'fee_rule_id',
    'business_id',
    'mode',
    'scope',
    'category_id',
    'previous_bps',
    'new_bps',
    'effective_at',
    'reason',
    'created_at',
  ],
  platform_settings: ['key', 'enabled', 'message', 'reason', 'updated_by', 'updated_at'],
  security_incidents: [
    'id',
    'title',
    'severity',
    'status',
    'summary',
    'personal_data_involved',
    'detected_at',
    'contained_at',
    'resolved_at',
    'owner_id',
    'created_by',
    'created_at',
    'updated_at',
  ],
  security_incident_events: ['id', 'incident_id', 'kind', 'note', 'created_by', 'created_at'],
  risk_flags: [
    'id',
    'kind',
    'subject_type',
    'subject_id',
    'details',
    'status',
    'review_note',
    'reviewed_by',
    'reviewed_at',
    'created_at',
  ],
  client_error_reports: [
    'id',
    'app',
    'platform',
    'app_version',
    'message',
    'stack',
    'route',
    'user_id',
    'created_at',
  ],
  promo_redemptions: [
    'id',
    'promo_code_id',
    'user_id',
    'merchant_order_id',
    'booking_id',
    'discount_fils',
    'created_at',
  ],
  business_client_notes: ['business_id', 'user_id', 'note', 'tags', 'updated_by', 'updated_at'],
  business_settings: [
    'business_id',
    'notify_new_order',
    'notify_new_booking',
    'notify_cancellation',
    'notify_review',
    'low_stock_threshold',
    'support_email',
    'support_phone',
    'updated_by',
    'updated_at',
    'notify_low_stock',
  ],
  simulated_psp_events: [
    'id',
    'body',
    'headers',
    'created_at',
    'next_attempt_at',
    'attempts',
    'delivered_at',
    'last_error',
  ],
  push_devices: [
    'id',
    'user_id',
    'token',
    'platform',
    'created_at',
    'last_seen_at',
    'revoked_at',
    'revoke_reason',
  ],
  consent_records: [
    'id',
    'user_id',
    'purpose',
    'granted',
    'source',
    'locale',
    'policy_version',
    'request_id',
    'created_at',
  ],
  account_deletion_requests: [
    'id',
    'user_id',
    'status',
    'reason',
    'requested_at',
    'scheduled_for',
    'canceled_at',
    'completed_at',
    'postponed_reason',
    'created_at',
    'updated_at',
  ],
  document_sequences: ['issuer_key', 'prefix', 'year', 'last_number'],
  tax_documents: [
    'id',
    'kind',
    'issuer',
    'business_id',
    'customer_user_id',
    'number',
    'earning_id',
    'source_type',
    'source_id',
    'credits_document_id',
    'tax_document',
    'seller',
    'buyer',
    'lines',
    'net_fils',
    'vat_fils',
    'total_fils',
    'currency',
    'rules_approved',
    'issued_at',
    'created_at',
  ],
  home_service_profiles: [
    'business_id',
    'status',
    'license_number',
    'license_authority',
    'license_expiry',
    'license_document_id',
    'travel_buffer_min',
    'min_order_fils',
    'submitted_at',
    'reviewed_at',
    'reviewed_by',
    'review_reason',
    'version',
    'created_at',
    'updated_at',
  ],
  home_service_areas: [
    'id',
    'business_id',
    'emirate_code',
    'area',
    'travel_fee_fils',
    'created_at',
  ],
  wishlist_items: ['user_id', 'product_id', 'created_at'],
  stock_alerts: ['id', 'user_id', 'variant_id', 'created_at', 'notified_at'],
  service_addons: [
    'id',
    'business_id',
    'service_id',
    'title',
    'price_fils',
    'duration_min',
    'status',
    'sort_order',
    'created_by',
    'created_at',
    'updated_at',
  ],
  portfolio_items: [
    'id',
    'business_id',
    'media_id',
    'service_id',
    'staff_id',
    'caption',
    'sort_order',
    'created_by',
    'created_at',
  ],
  booking_waitlist: [
    'id',
    'user_id',
    'business_id',
    'branch_id',
    'service_id',
    'staff_id',
    'date',
    'window_start',
    'window_end',
    'status',
    'notified_booking_id',
    'notified_at',
    'created_at',
    'updated_at',
  ],
  booking_travel_events: [
    'id',
    'booking_id',
    'business_id',
    'status',
    'actor_user_id',
    'occurred_at',
  ],
  legal_documents: [
    'id',
    'kind',
    'version',
    'title',
    'body',
    'summary_of_changes',
    'status',
    'effective_at',
    'created_by',
    'published_by',
    'published_at',
    'retired_at',
    'created_at',
    'updated_at',
  ],
  legal_acceptances: [
    'id',
    'user_id',
    'document_id',
    'kind',
    'version',
    'business_id',
    'locale',
    'source',
    'request_id',
    'accepted_at',
  ],
  payout_runs: [
    'id',
    'scheduled_for',
    'made_eligible',
    'payouts',
    'skipped',
    'finished_at',
    'created_at',
  ],
  cron_ticks: ['schedule', 'last_run_at', 'last_finished_at', 'last_failed_steps'],
};

export type User = Selectable<UsersTable>;
export type NewUser = Insertable<UsersTable>;
export type UserUpdate = Updateable<UsersTable>;
export type Address = Selectable<AddressesTable>;
export type Business = Selectable<BusinessesTable>;
export type Membership = Selectable<MembershipsTable>;
export type AdminAccount = Selectable<AdminAccountsTable>;
