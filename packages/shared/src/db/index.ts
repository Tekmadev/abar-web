/**
 * Database types generated from `supabase/migrations` by `pnpm db:types`. CI regenerates them
 * and fails when the committed file is out of date.
 */
import type { Enums } from './database.types';

export type {
  CompositeTypes,
  Database,
  Enums,
  Json,
  Tables,
  TablesInsert,
  TablesUpdate,
} from './database.types';
export { Constants } from './database.types';

export type RestaurantStatus = Enums<'restaurant_status'>;
export type MemberRole = Enums<'member_role'>;
export type OrderingMode = Enums<'ordering_mode'>;
export type PosProvider = Enums<'pos_provider'>;
export type QrKind = Enums<'qr_kind'>;
export type MenuStatus = Enums<'menu_status'>;
export type TagSource = Enums<'tag_source'>;
export type ImportStatus = Enums<'import_status'>;
export type ConsentChannel = Enums<'consent_channel'>;
export type ConsentSource = Enums<'consent_source'>;
export type OfferKind = Enums<'offer_kind'>;
export type RewardStatus = Enums<'reward_status'>;
export type RedemptionResult = Enums<'redemption_result'>;
export type PointsReason = Enums<'points_reason'>;
export type ReferralStatus = Enums<'referral_status'>;
export type OrderStatus = Enums<'order_status'>;
export type OrderChannel = Enums<'order_channel'>;
export type PrinterProvider = Enums<'printer_provider'>;
export type PrinterStatus = Enums<'printer_status'>;
export type PrintJobStatus = Enums<'print_job_status'>;
export type PushPlatform = Enums<'push_platform'>;
export type AutomationKind = Enums<'automation_kind'>;
export type MessageRoute = Enums<'message_route'>;
export type MessageChannel = Enums<'message_channel'>;
export type MessageStatus = Enums<'message_status'>;
export type SuppressionReason = Enums<'suppression_reason'>;
