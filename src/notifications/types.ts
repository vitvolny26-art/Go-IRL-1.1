import type { UserLanguage } from "../userLanguage.js";
import type { ReminderChannel } from "../reminderPreferences.js";

export type EventNotificationKind =
  | "join_confirmed" | "join_pending" | "join_waitlisted" | "request_approved" | "request_rejected"
  | "event_changed" | "event_cancelled" | "social.favorited" | "social.favorite_organizer_event_created"
  | "services.promotion_consent_requested"
  | "services.promotion_consent_decided"
  | "services.master001_owner_confirmation"
  | "services.booking_requested" | "services.booking_confirmed" | "services.booking_declined" | "services.booking_cancelled"
  | "services.booking_rescheduled" | "services.waitlist_slot_available"
  | "post_event.organizer_confirmation" | "post_event.participant_confirmation";

export type EventNotificationDeliveryKind = EventNotificationKind | "activity.organizer_join_alert" | "activity.coach_interest";

export type EventNotificationPayload = {
  eventId?: string; title?: Partial<Record<UserLanguage, string>>; activity?: Partial<Record<UserLanguage, string>>; date?: string; time?: string;
  address?: string; locationUrl?: string; cityId?: string; cityName?: string; changedFields?: string[]; subjectType?: "beauty_booking";
  bookingId?: string; bookingStatus?: string; finalPriceCzk?: number; waitlistId?: string; profileId?: string; serviceId?: string; reservationGuaranteed?: boolean;
  counterpartName?: string; organizerUserKey?: string; organizerName?: string; sourceEventId?: string; feedbackId?: string;
  postEventStage?: "organizer_initial" | "organizer_reminder1" | "organizer_feedback" | "organizer_cleanup" | "participant_confirmation" | "participant_cleanup";
  eventDate?: string; eventTime?: string; eventTimezone?: string; openPath?: string;
  ownerRequestId?: string; master001DecisionEnabled?: boolean;
  telegramMessageId?: string;
  deliveryMode?: "private_dm";
  feedbackResponseCount?: number; feedbackRatingCount?: number; feedbackAverageRating?: number | null;
  feedbackTagCounts?: Record<string, number>;
  feedbackRepeatYesCount?: number; feedbackRepeatNoCount?: number;
  feedbackSnapshotAt?: string;
  participantName?: string;
  joinedCount?: number;
  participantNames?: string[];
  capacity?: number;
  previousTelegramMessageId?: string; rollingPending?: boolean;
};

export type EventNotificationDelivery = { id: string; userKey: string; activityId?: string; kind: EventNotificationDeliveryKind; payload: EventNotificationPayload; attemptCount: number; provider: ReminderChannel; recipientId: string; recipientLastInboundAt?: string; language: UserLanguage; openUrl: string };
export type EventNotificationOutcome = { status: "sent"; providerMessageId?: string } | { status: "retry"; errorCode: string; retryAt: string } | { status: "failed"; errorCode: string } | { status: "cancelled"; reason: string };
