const transientHttpError = /^http_(?:408|429|5\d\d)$/;
const maxAttempts = 3;
const maxTimeoutAttempts = 2;
const baseDelayMs = 500;

const isTimeout = (error: unknown) => error instanceof Error && error.name === "AbortError";

// Native fetch reports DNS, TLS and connection failures as TypeError.
const isTransient = (error: unknown) => isTimeout(error)
  || error instanceof TypeError
  || (error instanceof Error && transientHttpError.test(error.message));

const wait = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/**
 * Retries one page request on transient failures, so a single hiccup does not mark the
 * whole source snapshot as partial. Permanent errors (404, empty body) fail immediately.
 */
export const withCinemaFetchRetry = async <T>(
  request: () => Promise<T>,
  delay: (milliseconds: number) => Promise<void> = wait,
): Promise<T> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      const limit = isTimeout(error) ? maxTimeoutAttempts : maxAttempts;
      if (attempt >= limit || !isTransient(error)) throw error;
      await delay(baseDelayMs * 3 ** (attempt - 1));
    }
  }
};

/** Runs `fn` with bounded concurrency; results keep the order of `values`. */
export const mapConcurrent = async <T, R>(
  values: readonly T[],
  concurrency: number,
  fn: (value: T) => Promise<R>,
) => {
  const results: Array<PromiseSettledResult<R>> = new Array(values.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < values.length) {
      const index = cursor++;
      try { results[index] = { status: "fulfilled", value: await fn(values[index]) }; }
      catch (reason) { results[index] = { status: "rejected", reason }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, worker));
  return results;
};

/** As `mapConcurrent`, but rejects with the first failure in input order. */
export const mapConcurrentOrThrow = async <T, R>(
  values: readonly T[],
  concurrency: number,
  fn: (value: T) => Promise<R>,
): Promise<R[]> => (await mapConcurrent(values, concurrency, fn)).map((result) => {
  if (result.status === "rejected") throw result.reason;
  return result.value;
});
