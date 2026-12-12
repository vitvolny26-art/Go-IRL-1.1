export const PUBLIC_READ_PAGE_DEFAULT = 25;
export const PUBLIC_READ_PAGE_MAX = 100;

export type PublicReadResource = "cities" | "events" | "movies" | "screenings" | "search";

export type PublicReadMeta = {
  request_id: string;
  page: number;
  page_size: number;
  total: number;
};

export type PublicReadSuccess<T> = {
  data: T[];
  meta: PublicReadMeta;
};

export type PublicReadError = {
  error: {
    code: string;
    message: string;
    details: Record<string, unknown>;
  };
  meta: { request_id: string };
};

export function publicReadSuccess<T>(
  requestId: string,
  data: T[],
  page: number,
  pageSize: number,
  total = data.length,
): PublicReadSuccess<T> {
  return {
    data,
    meta: { request_id: requestId, page, page_size: pageSize, total },
  };
}

export function publicReadError(
  requestId: string,
  code: string,
  message: string,
  details: Record<string, unknown> = {},
): PublicReadError {
  return {
    error: { code, message, details },
    meta: { request_id: requestId },
  };
}

export function parsePublicReadPagination(searchParams: URLSearchParams) {
  const page = parsePositiveInt(searchParams.get("page"), 1);
  const pageSize = parsePositiveInt(
    searchParams.get("page_size"),
    PUBLIC_READ_PAGE_DEFAULT,
  );
  if (pageSize > PUBLIC_READ_PAGE_MAX) {
    return { error: "page_size_exceeds_max" as const };
  }
  return { page, pageSize };
}

function parsePositiveInt(value: string | null, fallback: number) {
  if (value === null || /^\d+$/.test(value) === false) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function publicReadJson(
  body: PublicReadSuccess<unknown> | PublicReadError,
  status = "error" in body ? 400 : 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=30, stale-while-revalidate=120",
    },
  });
}
