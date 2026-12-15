import type { ApiMethod, ApiQuery } from "../cache.types";

export type ApiRequestError = Error & { code?: string; status?: number };

function buildUrl(api: string, query: ApiQuery = {}) {
  const searchParams = new URLSearchParams(
    Object.entries(query)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)]),
  );
  return searchParams.size ? `${api}?${searchParams}` : api;
}

export default async function requestApi<T>({
  api,
  method = "GET",
  query,
  data,
}: {
  api: string;
  method?: ApiMethod;
  query?: ApiQuery;
  data?: unknown;
}): Promise<T> {
  const isFormData = data instanceof FormData;
  const response = await fetch(buildUrl(api, query), {
    method,
    headers:
      data === undefined || isFormData
        ? undefined
        : { "Content-Type": "application/json" },
    body:
      data === undefined ? undefined : isFormData ? data : JSON.stringify(data),
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error: ApiRequestError = new Error(
      body?.error?.message ?? `Request failed with status ${response.status}`,
    );
    error.code = body?.error?.code;
    error.status = response.status;
    throw error;
  }
  return body as T;
}
