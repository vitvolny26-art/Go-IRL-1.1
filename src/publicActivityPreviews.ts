import { savePublicOfflineCards } from "./offlinePublicSnapshot";
import { supabase } from "./supabase";
import type { Language } from "./types";

export type PublicActivityPreview = {
  id: string;
  title: string;
  date: string;
  time: string;
  address: string;
  price: number;
};

type PublicActivityPreviewRow = {
  id: string;
  title_ru: string;
  title_cs: string;
  event_date: string;
  event_time: string;
  address: string;
  price: number;
};

export type PublicActivityCatalogRow = {
  id: string;
  category_id: string;
  activity_ru: string;
  activity_cs: string;
  title_ru: string;
  title_cs: string;
  description_ru: string;
  description_cs: string;
  event_date: string;
  event_time: string;
  city_id: string;
  address: string;
  activity_type: string;
  price: number;
  capacity: number;
  participant_count: number;
  urgent: boolean;
  popular: boolean;
};

type PublicActivityPreviewRpcClient = {
  rpc: (
    name: string,
    args: { p_requested_city_id: string; p_limit: number },
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
};

const localizedTitle = (row: PublicActivityPreviewRow, language: Language) =>
  language === "cs" ? row.title_cs : row.title_ru;

export const loadPublicActivityPreviews = async (
  cityId: string,
  language: Language,
  dependencies: { client?: PublicActivityPreviewRpcClient } = {},
): Promise<PublicActivityPreview[]> => {
  const client = dependencies.client || (supabase as unknown as PublicActivityPreviewRpcClient);
  const result = await client.rpc("go_irl_list_public_activity_previews", {
    p_requested_city_id: cityId,
    p_limit: 8,
  });
  if (result.error) throw result.error;

  const previews = ((result.data || []) as PublicActivityPreviewRow[]).slice(0, 4).map((row) => ({
    id: row.id,
    title: localizedTitle(row, language),
    date: row.event_date,
    time: row.event_time.slice(0, 5),
    address: row.address,
    price: Number(row.price) || 0,
  }));
  if (!dependencies.client) savePublicOfflineCards("activities", cityId, language, "preview", previews.map(row => ({ title: row.title, date: row.date + " " + row.time, location: row.address, until: row.date })));
  return previews;
};

export const loadPublicActivityCatalogRows = async (
  cityId: string,
  dependencies: { client?: PublicActivityPreviewRpcClient } = {},
): Promise<PublicActivityCatalogRow[]> => {
  const client = dependencies.client || (supabase as unknown as PublicActivityPreviewRpcClient);
  const result = await client.rpc("go_irl_list_public_activity_previews_v2", {
    p_requested_city_id: cityId,
    p_limit: 100,
  });
  if (result.error) throw result.error;
  return (result.data || []) as PublicActivityCatalogRow[];
};
