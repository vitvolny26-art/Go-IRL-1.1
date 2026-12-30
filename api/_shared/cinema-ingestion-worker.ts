import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "./env.js";
import { getCinemaAdapter } from "./cinema-adapters/premiere-cz.js";
import { registeredCinemaAdapterKeys } from "./cinema-adapters/register.js";
import {
  buildCinemaFetchSnapshotEvidence,
  cinemaFetchDownstreamPlan,
} from "./cinema-fetch-snapshot.js";
import { inspectCinemaSourceRegistryRow } from "./cinema-source-registry.js";
import { validateCinemaParseResult } from "./cinema-parse-validation.js";
import { normalizeCinemaParseResult } from "./cinema-normalize.js";
import {
  selectCanonicalMovieMatch,
  type CinemaMovieResolveCandidate,
} from "./cinema-movie-resolve.js";
import {
  enrichCinemaMovieFromTmdb,
  type CinemaMovieEnrichmentRow,
} from "./cinema-movie-enrichment.js";
import type {
  CinemaRawSnapshotPayload,
  CinemaSourceConfig,
} from "./cinema-ingestion-types.js";

type CinemaJobType = "FETCH" | "PARSE" | "RESOLVE" | "SYNC" | "ENRICH";

type CinemaIngestionJob = {
  id: string;
  job_type: string;
  source_config_id: string | null;
  snapshot_id: string | null;
  parse_run_id: string | null;
  attempt: number;
  max_attempts: number;
  payload: Record<string, unknown>;
};

type CinemaParseRun = {
  id: string;
  snapshot_id: string;
  source_config_id: string;
  status: string;
  records_valid: number;
  scope_complete: boolean;
};

type StagingRow = {
  id: string;
  external_movie_id: string | null;
  movie_fingerprint: string | null;
  title: string | null;
  original_title: string | null;
  release_year: number | null;
  duration_minutes: number | null;
  external_screening_id: string | null;
  screening_fingerprint: string | null;
  starts_at_local: string | null;
  normalized_payload: Record<string, unknown>;
};

// Keeps the PostgREST id filter well below common URL length limits.
const stagingUpdateBatchSize = 100;

const processableJobTypes: CinemaJobType[] = ["FETCH", "PARSE", "RESOLVE", "SYNC", "ENRICH"];

const adminClient = () => createClient(
  requireEnv("SUPABASE_URL"),
  requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const compactError = (error: unknown) => {
  if (!(error instanceof Error)) return "unknown_error";
  return error.message.replace(/[^A-Za-z0-9:_./ -]/g, "").slice(0, 500) || error.name;
};

const retryDelayMinutes = (attempt: number) => Math.min(360, 5 * 2 ** Math.max(0, attempt - 1));

const loadSource = async (db: SupabaseClient, id: string) => {
  const { data, error } = await db.from("cinema_sources").select("*").eq("id", id).single();
  if (error || !data) throw new Error(`cinema_source_load_failed:${error?.code || "not_found"}`);
  return data as CinemaSourceConfig & { consecutive_failures: number };
};

const enqueue = async (
  db: SupabaseClient,
  values: {
    job_type: string;
    source_config_id?: string | null;
    snapshot_id?: string | null;
    parse_run_id?: string | null;
    dedupe_key: string;
    payload?: Record<string, unknown>;
    priority?: number;
  },
) => {
  const { error } = await db.from("cinema_ingestion_jobs").insert({
    priority: 100,
    payload: {},
    ...values,
  });
  if (error && error.code !== "23505") throw new Error(`cinema_job_enqueue_failed:${error.code}`);
};

export const kino001bWorkerReadySourceIds = [
  "uk_kyiv_planetakino",
  "cs_prague_cinemacity",
  "cs_prague_cinestar",
  "cs_prague_premiere",
  "en_london_picturehouse_ritzy",
  "pl_warsaw_cinemacity",
  "sk_bratislava_cinemacity",
] as const;

type CinemaDueSource = {
  id: string;
  venue_id: string;
  source_id: string;
  timezone: string;
  fetch_interval_minutes: number;
};

export type Kino001BEnqueueSummary = {
  considered: number;
  enqueued: number;
  duplicate: number;
  sourceIds: string[];
};

const localDate = (instant: Date, timezone: string) => new Intl.DateTimeFormat("en-CA", {
  timeZone: timezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(instant);

export async function enqueueKino001BWorkerReadySources(options: {
  now?: Date;
  db?: SupabaseClient;
} = {}): Promise<Kino001BEnqueueSummary> {
  const db = options.db || adminClient();
  const now = options.now || new Date();
  const nowIso = now.toISOString();
  const { data, error } = await db.from("cinema_sources")
    .select("id,venue_id,source_id,timezone,fetch_interval_minutes")
    .in("source_id", [...kino001bWorkerReadySourceIds])
    .eq("enabled", true)
    .lte("next_fetch_at", nowIso)
    .order("next_fetch_at", { ascending: true })
    .limit(kino001bWorkerReadySourceIds.length);
  if (error) throw new Error(`cinema_due_source_load_failed:${error.code}`);

  const sources = (data || []) as CinemaDueSource[];
  const summary: Kino001BEnqueueSummary = {
    considered: sources.length,
    enqueued: 0,
    duplicate: 0,
    sourceIds: [],
  };

  for (const source of sources) {
    if (!kino001bWorkerReadySourceIds.includes(source.source_id as typeof kino001bWorkerReadySourceIds[number])) {
      throw new Error("kino001b_source_not_worker_ready");
    }
    const dedupeKey = `fetch:${source.id}:${localDate(now, source.timezone)}`;
    const { error: insertError } = await db.from("cinema_ingestion_jobs").insert({
      job_type: "FETCH",
      source_config_id: source.id,
      dedupe_key: dedupeKey,
      payload: { venue_id: source.venue_id, source_id: source.source_id },
      priority: 100,
    });
    if (insertError && insertError.code !== "23505") {
      throw new Error(`cinema_job_enqueue_failed:${insertError.code}`);
    }
    if (insertError?.code === "23505") summary.duplicate += 1;
    else {
      summary.enqueued += 1;
      summary.sourceIds.push(source.source_id);
    }

    const intervalMinutes = Math.max(1, Math.min(Number(source.fetch_interval_minutes) || 1, 10_080));
    const nextFetchAt = new Date(now.getTime() + intervalMinutes * 60_000).toISOString();
    const { error: updateError } = await db.from("cinema_sources")
      .update({ last_attempt_at: nowIso, next_fetch_at: nextFetchAt })
      .eq("id", source.id);
    if (updateError) throw new Error(`cinema_source_schedule_update_failed:${updateError.code}`);
  }

  return summary;
}


type CinemaConnectedDailySource = {
  id: string;
  venue_id: string;
  source_id: string;
  adapter_key: string;
  source_url: string;
  parser_version: string;
  timezone: string;
  enabled: boolean;
  fetch_interval_minutes: number;
  expected_horizon_days: number;
  min_records: number;
  last_attempt_at: string | null;
  last_success_at: string | null;
  consecutive_failures: number;
  cinema_venues: {
    city_id: string;
    city_name: string;
    active: boolean;
    monitor_enabled: boolean;
    trust_score: number | string | null;
    last_fetch_status: string | null;
    schedule_known_until: string | null;
    timezone: string;
  } | null;
};

export type CinemaDailyEnqueueOutcome = {
  source_config_id: string;
  source_id: string;
  city_id: string | null;
  city_name: string | null;
  adapter_key: string;
  status: "enqueued" | "duplicate" | "fail_closed";
  reason: string | null;
};

export type CinemaDailyEnqueueSummary = {
  mode: "registry_driven_daily_enqueue";
  considered: number;
  enqueued: number;
  duplicate: number;
  failClosed: number;
  outcomes: CinemaDailyEnqueueOutcome[];
};

export async function enqueueConnectedCinemaSourcesForDailyRun(options: {
  now?: Date;
  db?: SupabaseClient;
} = {}): Promise<CinemaDailyEnqueueSummary> {
  const db = options.db || adminClient();
  const now = options.now || new Date();
  const nowIso = now.toISOString();
  const { data, error } = await db.from("cinema_sources")
    .select("id,venue_id,source_id,adapter_key,source_url,parser_version,timezone,enabled,fetch_interval_minutes,expected_horizon_days,min_records,last_attempt_at,last_success_at,consecutive_failures,cinema_venues!inner(city_id,city_name,active,monitor_enabled,trust_score,last_fetch_status,schedule_known_until,timezone)")
    .eq("enabled", true)
    .eq("cinema_venues.active", true)
    .eq("cinema_venues.monitor_enabled", true)
    .order("source_id", { ascending: true })
    .limit(500);
  if (error) throw new Error(`cinema_connected_source_load_failed:${error.code}`);

  const sources = (data || []) as unknown as CinemaConnectedDailySource[];
  const registeredAdapters = new Set(registeredCinemaAdapterKeys);
  const summary: CinemaDailyEnqueueSummary = {
    mode: "registry_driven_daily_enqueue",
    considered: sources.length,
    enqueued: 0,
    duplicate: 0,
    failClosed: 0,
    outcomes: [],
  };

  for (const source of sources) {
    const venue = source.cinema_venues;
    if (!venue || !venue.active || !venue.monitor_enabled) {
      summary.failClosed += 1;
      summary.outcomes.push({
        source_config_id: source.id,
        source_id: source.source_id,
        city_id: venue?.city_id ?? null,
        city_name: venue?.city_name ?? null,
        adapter_key: source.adapter_key,
        status: "fail_closed",
        reason: "venue_not_monitorable",
      });
      continue;
    }
    const registry = inspectCinemaSourceRegistryRow(source, registeredAdapters, now);
    if (!registry.adapterRegistered) {
      summary.failClosed += 1;
      summary.outcomes.push({
        source_config_id: source.id,
        source_id: source.source_id,
        city_id: venue.city_id,
        city_name: venue.city_name,
        adapter_key: source.adapter_key,
        status: "fail_closed",
        reason: "adapter_unregistered",
      });
      continue;
    }
    if (!registry.configurationReady) {
      summary.failClosed += 1;
      summary.outcomes.push({
        source_config_id: source.id,
        source_id: source.source_id,
        city_id: venue.city_id,
        city_name: venue.city_name,
        adapter_key: source.adapter_key,
        status: "fail_closed",
        reason: "source_registry_invalid",
      });
      continue;
    }

    const dedupeKey = `fetch:${source.id}:${localDate(now, source.timezone)}`;
    const { error: insertError } = await db.from("cinema_ingestion_jobs").insert({
      job_type: "FETCH",
      source_config_id: source.id,
      dedupe_key: dedupeKey,
      payload: {
        venue_id: source.venue_id,
        source_id: source.source_id,
        city_id: venue.city_id,
      },
      priority: 100,
    });
    if (insertError && insertError.code !== "23505") {
      throw new Error(`cinema_job_enqueue_failed:${insertError.code}`);
    }

    const status = insertError?.code === "23505" ? "duplicate" : "enqueued";
    if (status === "duplicate") summary.duplicate += 1;
    else summary.enqueued += 1;
    summary.outcomes.push({
      source_config_id: source.id,
      source_id: source.source_id,
      city_id: venue.city_id,
      city_name: venue.city_name,
      adapter_key: source.adapter_key,
      status,
      reason: null,
    });

    const intervalMinutes = Math.max(1, Math.min(Number(source.fetch_interval_minutes) || 1, 10_080));
    const nextFetchAt = new Date(now.getTime() + intervalMinutes * 60_000).toISOString();
    const { error: updateError } = await db.from("cinema_sources")
      .update({ last_attempt_at: nowIso, next_fetch_at: nextFetchAt })
      .eq("id", source.id);
    if (updateError) throw new Error(`cinema_source_schedule_update_failed:${updateError.code}`);
  }

  return summary;
}

const finishJob = async (
  db: SupabaseClient,
  job: CinemaIngestionJob,
  success: boolean,
  result: Record<string, unknown> = {},
  errorMessage: string | null = null,
  retryMinutes: number | null = null,
) => {
  const { error } = await db.rpc("cinema_finish_ingestion_job", {
    p_job_id: job.id,
    p_success: success,
    p_result: result,
    p_error_message: errorMessage,
    p_retry_after_minutes: retryMinutes,
  });
  if (error) throw new Error(`cinema_job_finish_failed:${error.code}`);
};

const processFetch = async (db: SupabaseClient, job: CinemaIngestionJob) => {
  if (!job.source_config_id) throw new Error("cinema_fetch_missing_source_config");
  const source = await loadSource(db, job.source_config_id);
  if (!source.enabled) {
    await finishJob(db, job, true, { skipped: "source_disabled" });
    return;
  }

  const adapter = getCinemaAdapter(source.adapter_key);
  const payload = await adapter.fetchSnapshot(source);
  const evidence = buildCinemaFetchSnapshotEvidence({
    source,
    payload,
    workerJobId: job.id,
  });
  const fetchStatus = evidence.fetchStatus;
  const contentHash = evidence.contentHash;

  const { data: snapshot, error: insertError } = await db
    .from("cinema_source_snapshots")
    .insert(evidence.row)
    .select("id")
    .single();
  if (insertError || !snapshot) throw new Error(`cinema_snapshot_insert_failed:${insertError?.code || "unknown"}`);

  const downstream = cinemaFetchDownstreamPlan(fetchStatus);

  if (downstream.archiveDrive) {
    await enqueue(db, {
      job_type: "ARCHIVE_DRIVE",
      source_config_id: source.id,
      snapshot_id: snapshot.id,
      dedupe_key: `archive-drive:${snapshot.id}`,
      payload: { content_hash: contentHash },
      priority: 50,
    });
  }

  if (downstream.parse) {
    await enqueue(db, {
      job_type: "PARSE",
      source_config_id: source.id,
      snapshot_id: snapshot.id,
      dedupe_key: `parse:${snapshot.id}:${source.parser_version}`,
      payload: { content_hash: contentHash },
      priority: 70,
    });
  }

  if (fetchStatus === "fetched") {
    await db.from("cinema_sources").update({ consecutive_failures: 0 }).eq("id", source.id);
    await finishJob(db, job, true, {
      snapshot_id: snapshot.id,
      content_hash: contentHash,
      pages: payload.pages.length,
    });
    return;
  }

  await db.from("cinema_sources").update({
    consecutive_failures: Number(source.consecutive_failures || 0) + 1,
  }).eq("id", source.id);

  const message = fetchStatus === "failed" ? "cinema_fetch_failed" : "cinema_fetch_partial";
  await finishJob(
    db,
    job,
    false,
    { snapshot_id: snapshot.id, content_hash: contentHash, pages: payload.pages.length },
    message,
    retryDelayMinutes(job.attempt),
  );
};

const processParse = async (db: SupabaseClient, job: CinemaIngestionJob) => {
  if (!job.source_config_id || !job.snapshot_id) throw new Error("cinema_parse_missing_identity");
  const source = await loadSource(db, job.source_config_id);
  const { data: snapshot, error: snapshotError } = await db
    .from("cinema_source_snapshots")
    .select("id,raw_payload,fetch_status")
    .eq("id", job.snapshot_id)
    .single();
  if (snapshotError || !snapshot?.raw_payload) throw new Error(`cinema_snapshot_load_failed:${snapshotError?.code || "missing_payload"}`);

  const adapter = getCinemaAdapter(source.adapter_key);
  const adapterParsed = adapter.parseSnapshot(source, snapshot.raw_payload as CinemaRawSnapshotPayload);
  const parsed = normalizeCinemaParseResult(source, adapterParsed);
  const validation = validateCinemaParseResult(source, parsed);
  const status = validation.scopeComplete ? "success" : "quarantined";

  const { data: parseRun, error: parseError } = await db
    .from("cinema_parse_runs")
    .upsert({
      snapshot_id: job.snapshot_id,
      source_config_id: source.id,
      adapter_key: source.adapter_key,
      parser_version: source.parser_version,
      status,
      completed_at: new Date().toISOString(),
      records_parsed: parsed.records_parsed,
      records_valid: parsed.records_valid,
      records_rejected: parsed.records_rejected,
      min_schedule_date: parsed.min_schedule_date,
      max_schedule_date: parsed.max_schedule_date,
      expected_until: parsed.expected_until,
      fetch_complete: parsed.fetch_complete,
      parser_complete: parsed.parser_complete,
      scope_complete: validation.scopeComplete,
      fatal_error: parsed.fatal_error,
      zero_result: parsed.zero_result,
      error_message: validation.errorMessage,
      metrics: validation.metrics,
    }, { onConflict: "snapshot_id,parser_version" })
    .select("id")
    .single();
  if (parseError || !parseRun) throw new Error(`cinema_parse_run_upsert_failed:${parseError?.code || "unknown"}`);

  if (parsed.rows.length) {
    const stagingRows = parsed.rows.map((row, index) => ({
      parse_run_id: parseRun.id,
      source_config_id: source.id,
      row_no: index + 1,
      external_screening_id: row.external_screening_id,
      screening_fingerprint: row.screening_fingerprint,
      external_movie_id: row.external_movie_id,
      movie_fingerprint: row.movie_fingerprint,
      title: row.title,
      original_title: row.original_title,
      release_year: row.release_year,
      duration_minutes: row.duration_minutes,
      starts_at_local: validation.rowValidationErrors[index]?.includes("starts_at_local_invalid")
        ? null
        : row.starts_at_local,
      timezone: row.timezone || source.timezone,
      normalized_payload: row,
      validation_errors: validation.rowValidationErrors[index] || [],
      safe_to_write: false,
      sync_status: "pending",
    }));
    const { error } = await db.from("cinema_screening_staging")
      .upsert(stagingRows, { onConflict: "parse_run_id,row_no" });
    if (error) throw new Error(`cinema_staging_upsert_failed:${error.code}`);
  }

  if (validation.scopeComplete) {
    await enqueue(db, {
      job_type: "RESOLVE",
      source_config_id: source.id,
      snapshot_id: job.snapshot_id,
      parse_run_id: parseRun.id,
      dedupe_key: `resolve:${parseRun.id}`,
      priority: 80,
    });
  }

  await finishJob(db, job, true, {
    parse_run_id: parseRun.id,
    status,
    records_valid: parsed.records_valid,
    scope_complete: validation.scopeComplete,
    expected_until: parsed.expected_until,
    max_schedule_date: parsed.max_schedule_date,
  });
};

const exactSourceMapping = async (
  db: SupabaseClient,
  sourceId: string,
  externalMovieId: string,
) => {
  const { data, error } = await db.from("cinema_movie_sources")
    .select("movie_id")
    .eq("source_id", sourceId)
    .eq("external_movie_id", externalMovieId)
    .maybeSingle();
  if (error) throw new Error(`cinema_movie_source_lookup_failed:${error.code}`);
  return data?.movie_id as string | undefined;
};

const persistSourceMapping = async (
  db: SupabaseClient,
  sourceId: string,
  externalMovieId: string,
  movieId: string,
  sourceUrl: string | null,
) => {
  const { error } = await db.from("cinema_movie_sources").insert({
    movie_id: movieId,
    source_id: sourceId,
    external_movie_id: externalMovieId,
    source_url: sourceUrl,
  });
  if (!error) return movieId;
  if (error.code !== "23505") throw new Error(`cinema_movie_source_insert_failed:${error.code}`);
  return (await exactSourceMapping(db, sourceId, externalMovieId)) || movieId;
};

const resolveMovie = async (
  db: SupabaseClient,
  source: CinemaSourceConfig,
  row: StagingRow,
): Promise<{ movieId?: string; error?: string }> => {
  if (!row.external_movie_id || !row.movie_fingerprint || !row.title) return { error: "movie_identity_missing" };

  // 1) Exact source provenance always wins.
  const mapped = await exactSourceMapping(db, source.source_id, row.external_movie_id);
  if (mapped) return { movieId: mapped };

  // 2) Exact normalized fingerprint is deterministic within a source identity.
  const { data: fingerprintMovie, error: fpError } = await db.from("cinema_movies")
    .select("id")
    .eq("movie_fingerprint", row.movie_fingerprint)
    .maybeSingle();
  if (fpError) throw new Error(`cinema_movie_fingerprint_lookup_failed:${fpError.code}`);
  if (fingerprintMovie?.id) {
    return { movieId: await persistSourceMapping(
      db,
      source.source_id,
      row.external_movie_id,
      fingerprintMovie.id,
      typeof row.normalized_payload.source_url === "string" ? row.normalized_payload.source_url : null,
    ) };
  }

  // 3) Source-independent canonical match.
  let candidateQuery = db.from("cinema_movies")
    .select("id,title,original_title,release_year,duration_minutes");

  if (row.release_year) {
    candidateQuery = candidateQuery.or(`release_year.eq.${row.release_year},release_year.is.null`);
  } else if (row.duration_minutes) {
    candidateQuery = candidateQuery
      .gte("duration_minutes", Math.max(1, row.duration_minutes - 5))
      .lte("duration_minutes", row.duration_minutes + 5);
  } else {
    return { error: "canonical_movie_identity_insufficient" };
  }

  const { data: candidates, error: candidatesError } = await candidateQuery.limit(500);
  if (candidatesError) throw new Error(`cinema_movie_fallback_lookup_failed:${candidatesError.code}`);

  const decision = selectCanonicalMovieMatch({
    title: row.title,
    originalTitle: row.original_title,
    releaseYear: row.release_year,
    durationMinutes: row.duration_minutes,
  }, (candidates || []) as CinemaMovieResolveCandidate[]);

  if (decision.status === "ambiguous") return { error: "ambiguous_movie_match" };
  if (decision.status === "matched") {
    return { movieId: await persistSourceMapping(
      db,
      source.source_id,
      row.external_movie_id,
      decision.movieId,
      typeof row.normalized_payload.source_url === "string" ? row.normalized_payload.source_url : null,
    ) };
  }

  // 4) Genuinely new movie. The DB RPC retains transaction/advisory-lock
  // concurrency and idempotent source mapping guards.
  const { data: movieId, error } = await db.rpc("cinema_resolve_or_create_movie", {
    p_source_id: source.source_id,
    p_external_movie_id: row.external_movie_id,
    p_title: row.title,
    p_movie_fingerprint: row.movie_fingerprint,
    p_original_title: row.original_title,
    p_release_year: row.release_year,
    p_duration_minutes: row.duration_minutes,
    p_source_url: typeof row.normalized_payload.source_url === "string" ? row.normalized_payload.source_url : null,
  });
  if (error || !movieId) throw new Error(`cinema_movie_create_resolver_failed:${error?.code || "no_movie_id"}`);
  return { movieId: movieId as string };
};

const persistMovieMetadata = async (
  db: SupabaseClient,
  movieId: string,
  sourceId: string,
  payload: Record<string, unknown>,
) => {
  const { data: current, error: currentError } = await db.from("cinema_movies")
    .select("original_title,release_year,duration_minutes,poster_url,genres,imdb_rating,countries,original_language,age_rating,synopsis_generated,director,lead_actors")
    .eq("id", movieId)
    .single();
  if (currentError || !current) throw new Error(`cinema_movie_metadata_load_failed:${currentError?.code || "not_found"}`);

  const textValue = (value: unknown) => typeof value === "string" ? value.trim() : "";
  const stringList = (value: unknown, limit: number) => Array.isArray(value)
    ? [...new Set(value.filter((item): item is string => typeof item === "string")
      .map((item) => item.trim()).filter(Boolean))].slice(0, limit)
    : [];
  const hasList = (value: unknown) => Array.isArray(value) && value.length > 0;

  const patch: Record<string, unknown> = {};
  const originalTitle = textValue(payload.original_title);
  const releaseYear = Number(payload.release_year || 0);
  const durationMinutes = Number(payload.duration_minutes || 0);
  const posterUrl = textValue(payload.poster_url);
  const genres = stringList(payload.genres, 8);
  const countries = stringList(payload.countries, 8);
  const originalLanguage = textValue(payload.original_language);
  const ageRating = textValue(payload.age_rating);
  const description = textValue(payload.description);
  const director = textValue(payload.director);
  const leadActors = stringList(payload.lead_actors, 8);

  if (!current.original_title && originalTitle) patch.original_title = originalTitle;
  if (!current.release_year && Number.isInteger(releaseYear) && releaseYear >= 1888 && releaseYear <= 2200) patch.release_year = releaseYear;
  if (!current.duration_minutes && Number.isFinite(durationMinutes) && durationMinutes > 0 && durationMinutes <= 600) patch.duration_minutes = Math.round(durationMinutes);
  if (!current.poster_url && posterUrl) {
    patch.poster_url = posterUrl;
    patch.poster_source = sourceId;
  }
  if (!hasList(current.genres) && genres.length) patch.genres = genres;
  if (current.imdb_rating == null && typeof payload.imdb_rating === "number" && Number.isFinite(payload.imdb_rating) && payload.imdb_rating >= 0 && payload.imdb_rating <= 10) {
    patch.imdb_rating = payload.imdb_rating;
    patch.rating_status = "available";
    patch.rating_checked_at = new Date().toISOString();
  }
  if (!hasList(current.countries) && countries.length) patch.countries = countries;
  if (!current.original_language && originalLanguage) patch.original_language = originalLanguage;
  if (!current.age_rating && ageRating) patch.age_rating = ageRating;
  if (!current.synopsis_generated && description) {
    patch.synopsis_generated = description;
    patch.synopsis_source = sourceId;
  }
  if (!current.director && director) patch.director = director;
  if (!hasList(current.lead_actors) && leadActors.length) patch.lead_actors = leadActors;

  if (!Object.keys(patch).length) return;
  const { error } = await db.from("cinema_movies").update(patch).eq("id", movieId);
  if (error) throw new Error(`cinema_movie_metadata_update_failed:${error.code}`);
};

const processResolve = async (db: SupabaseClient, job: CinemaIngestionJob) => {
  if (!job.source_config_id || !job.parse_run_id) throw new Error("cinema_resolve_missing_identity");
  const source = await loadSource(db, job.source_config_id);
  const { data: parseRunData, error: parseRunError } = await db.from("cinema_parse_runs")
    .select("id,snapshot_id,source_config_id,status,records_valid,scope_complete")
    .eq("id", job.parse_run_id)
    .single();
  if (parseRunError || !parseRunData) throw new Error(`cinema_parse_run_load_failed:${parseRunError?.code || "not_found"}`);
  const parseRun = parseRunData as CinemaParseRun;
  if (!parseRun.scope_complete || parseRun.status !== "success") {
    await finishJob(db, job, true, { skipped: "parse_run_not_complete" });
    return;
  }

  const { data: rowsData, error: rowsError } = await db.from("cinema_screening_staging")
    .select("id,external_movie_id,movie_fingerprint,title,original_title,release_year,duration_minutes,external_screening_id,screening_fingerprint,starts_at_local,normalized_payload")
    .eq("parse_run_id", parseRun.id)
    .order("row_no");
  if (rowsError) throw new Error(`cinema_staging_load_failed:${rowsError.code}`);
  const rows = rowsData as StagingRow[];
  if (!rows.length || rows.length !== parseRun.records_valid) throw new Error("cinema_staging_count_mismatch");

  const cache = new Map<string, { movieId?: string; error?: string }>();
  const stagingUpdates = new Map<string, { update: Record<string, unknown>; ids: string[] }>();
  let unresolved = 0;
  for (const row of rows) {
    const key = `${row.external_movie_id || ""}|${row.movie_fingerprint || ""}`;
    let resolved = cache.get(key);
    if (!resolved) {
      resolved = await resolveMovie(db, source, row);
      if (resolved.movieId) await persistMovieMetadata(db, resolved.movieId, source.source_id, row.normalized_payload);
      cache.set(key, resolved);
    }
    const identitySafe = Boolean(row.external_screening_id || row.screening_fingerprint);
    const safe = Boolean(resolved.movieId && row.starts_at_local && identitySafe);
    const update = {
      movie_id: resolved.movieId || null,
      safe_to_write: safe,
      sync_status: safe ? "resolved" : "rejected",
      validation_errors: safe ? [] : [resolved.error || "screening_not_safe_to_write"],
    };
    const updateKey = JSON.stringify(update);
    const group = stagingUpdates.get(updateKey);
    if (group) group.ids.push(row.id);
    else stagingUpdates.set(updateKey, { update, ids: [row.id] });
    if (!safe) unresolved += 1;
  }

  // Screenings of one film share the same outcome, so write them together.
  for (const { update, ids } of stagingUpdates.values()) {
    for (let offset = 0; offset < ids.length; offset += stagingUpdateBatchSize) {
      const { error } = await db.from("cinema_screening_staging")
        .update(update)
        .in("id", ids.slice(offset, offset + stagingUpdateBatchSize));
      if (error) throw new Error(`cinema_staging_resolve_update_failed:${error.code}`);
    }
  }

  if (unresolved > 0) {
    await db.from("cinema_parse_runs").update({
      status: "quarantined",
      error_message: `movie_resolution_incomplete:${unresolved}`,
    }).eq("id", parseRun.id);
    await finishJob(db, job, true, { parse_run_id: parseRun.id, unresolved, quarantined: true });
    return;
  }

  await enqueue(db, {
    job_type: "SYNC",
    source_config_id: source.id,
    snapshot_id: parseRun.snapshot_id,
    parse_run_id: parseRun.id,
    dedupe_key: `sync:${parseRun.id}`,
    priority: 90,
  });
  await finishJob(db, job, true, { parse_run_id: parseRun.id, resolved: rows.length });
};

const processSync = async (db: SupabaseClient, job: CinemaIngestionJob) => {
  if (!job.parse_run_id) throw new Error("cinema_sync_missing_parse_run");
  const { data: syncRunId, error } = await db.rpc("cinema_apply_parse_run", {
    p_parse_run_id: job.parse_run_id,
  });
  if (error || !syncRunId) throw new Error(`cinema_atomic_sync_failed:${error?.code || "no_sync_run_id"}`);

  const { data: audit, error: auditError } = await db.from("cinema_sync_runs")
    .select("id,parse_run_id,records_seen,records_inserted,records_updated,records_reactivated,records_removed,schedule_known_from,schedule_known_until")
    .eq("id", syncRunId)
    .single();
  if (auditError || !audit) throw new Error(`cinema_sync_audit_load_failed:${auditError?.code || "not_found"}`);

  await finishJob(db, job, true, {
    parse_run_id: job.parse_run_id,
    sync_run_id: syncRunId,
    source_metadata_persisted: true,
    screening_lifecycle: {
      records_seen: audit.records_seen,
      inserted: audit.records_inserted,
      updated: audit.records_updated,
      reactivated: audit.records_reactivated,
      removed: audit.records_removed,
      authoritative_from: audit.schedule_known_from,
      authoritative_until: audit.schedule_known_until,
    },
    external_enrichment_requested: 0,
  });
};

const processEnrich = async (db: SupabaseClient, job: CinemaIngestionJob) => {
  const movieId = typeof job.payload.movie_id === "string" ? job.payload.movie_id : "";
  if (!movieId) throw new Error("cinema_enrich_missing_movie_id");

  const { data, error } = await db.from("cinema_movies")
    .select("id,title,original_title,release_year,duration_minutes,genres,countries,original_language,age_rating,imdb_id,rating_status,poster_url,poster_source,synopsis_source,synopsis_generated,director,lead_actors,external_ids")
    .eq("id", movieId)
    .single();
  if (error || !data) throw new Error(`cinema_enrich_movie_load_failed:${error?.code || "not_found"}`);

  const result = await enrichCinemaMovieFromTmdb(data as CinemaMovieEnrichmentRow);
  if (result.status !== "matched") {
    await finishJob(db, job, true, {
      movie_id: movieId,
      provider: result.provider,
      skipped: result.status,
      ...(result.status === "ambiguous" ? { candidate_ids: result.candidateIds } : {}),
    });
    return;
  }

  const updatedFields = Object.keys(result.update);
  if (updatedFields.length) {
    const { error: updateError } = await db.from("cinema_movies")
      .update(result.update)
      .eq("id", movieId);
    if (updateError) throw new Error(`cinema_enrich_movie_update_failed:${updateError.code}`);
  }

  await finishJob(db, job, true, {
    movie_id: movieId,
    provider: result.provider,
    tmdb_id: result.tmdbId,
    updated_fields: updatedFields,
  });
};

const processJob = async (db: SupabaseClient, job: CinemaIngestionJob) => {
  switch (job.job_type) {
    case "FETCH": return processFetch(db, job);
    case "PARSE": return processParse(db, job);
    case "RESOLVE": return processResolve(db, job);
    case "SYNC": return processSync(db, job);
    case "ENRICH": return processEnrich(db, job);
    default: throw new Error(`cinema_worker_unsupported_job:${job.job_type}`);
  }
};

export type CinemaWorkerSummary = {
  claimed: number;
  succeeded: number;
  retriedOrFailed: number;
  durationMs: number;
};

export async function runCinemaIngestionWorkerBatch(options: {
  workerId?: string;
  limit?: number;
  db?: SupabaseClient;
} = {}): Promise<CinemaWorkerSummary> {
  const started = Date.now();
  const db = options.db || adminClient();
  const workerId = options.workerId || `cinema-worker:${process.pid}`;
  const { data, error } = await db.rpc("cinema_claim_ingestion_jobs", {
    p_worker: workerId,
    p_limit: Math.max(1, Math.min(options.limit ?? 10, 100)),
    p_job_types: processableJobTypes,
  });
  if (error) throw new Error(`cinema_job_claim_failed:${error.code}`);
  const jobs = (data || []) as CinemaIngestionJob[];
  const summary: CinemaWorkerSummary = { claimed: jobs.length, succeeded: 0, retriedOrFailed: 0, durationMs: 0 };

  for (const job of jobs) {
    try {
      await processJob(db, job);
      summary.succeeded += 1;
    } catch (error) {
      const message = compactError(error);
      try {
        await finishJob(db, job, false, {}, message, retryDelayMinutes(job.attempt));
      } catch (finishError) {
        console.error("cinema_worker_finish_error", { jobId: job.id, code: compactError(finishError) });
      }
      summary.retriedOrFailed += 1;
    }
  }

  summary.durationMs = Date.now() - started;
  return summary;
}
