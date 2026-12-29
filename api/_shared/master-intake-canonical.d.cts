export type MasterIntakeProfile = {
  phone: string;
  public_email: boolean;
  contact_channels: Partial<Record<"telegram"|"whatsapp"|"messenger"|"instagram"|"facebook"|"viber",string>>;
  profile_details: {
    display_name:string; public_location:string; exact_address:string; about:string; spoken_languages:string;
    experience:string; specialization_detail:string; hygiene:string; materials:string; certificates:string; booking_notes:string;
    portrait_url:string; portfolio_urls:string[];
  };
  services: Array<{name:string;price_czk:number;price_kind:"fixed"|"from";duration_minutes:number;buffer_minutes:number}>;
  booking_mode:"call_only"|"semi_automatic"|"automatic";
  availability:{weekdays:string[];start_time:string;end_time:string;break_start:string;break_end:string};
};
export function normalizeMasterProfile(raw: Record<string,unknown>): MasterIntakeProfile|null;
