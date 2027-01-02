import { useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { createSendOnce } from "@/lib/send-once";
import { fetchAllPages } from "@/lib/all-pages";
import { friendlyErrorMessage, friendlyFieldMessage } from "@/lib/error-message";

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:5085/api";

export type ListMeta = { page: number; limit: number; total: number; totalPages: number };
export type Paginated<T> = { results: T[] } & ListMeta;

type Envelope<T> = { success: true; message: string; data: T; meta?: ListMeta };

type Problem = {
  type: string;
  title: string;
  status: number;
  detail: string;
  extensions?: { fields?: Record<string, string>; code?: string };
};

/** Fired on a 401 from anywhere but /auth: the session is gone, AuthProvider sends the user to login. */
export const UNAUTHORIZED_EVENT = "auth:unauthorized";

/**
 * A non-2xx response, carrying the RFC 7807 problem the server sent (docs/api.md §1.2).
 * `extensions.fields` only appears on 400s from Zod validation — a flat field→message map.
 */
export class ApiError extends Error {
  status: number;
  fields?: Record<string, string>;
  /** Machine-readable reason on some 4xx, e.g. PASSWORD_CHANGE_REQUIRED. */
  code?: string;

  /** What the server said, unedited -- for logs and for matching specific cases. `message` is the friendly one. */
  detail: string;

  constructor(status: number, body: unknown) {
    const problem = toProblem(status, body);
    const fields = problem.extensions?.fields;
    // Every toast/form shows `message`, so the plain-words version lives here once (lib/error-message.ts).
    super(friendlyErrorMessage({ status, detail: problem.detail, fields }));
    this.name = "ApiError";
    this.status = status;
    this.detail = problem.detail;
    this.fields = fields;
    this.code = problem.extensions?.code;
  }

  /** First rejection for a field, in plain words, or undefined if that field was accepted — ready to attach to a form. */
  fieldError(field: string): string | undefined {
    const raw = this.fields?.[field];
    if (raw === undefined) return undefined;
    const friendly = friendlyFieldMessage(raw);
    // Zod's fragments ("must be a number") read as a sentence under the field once capitalised.
    return friendly === raw.trim() ? raw : `This ${friendly}.`;
  }
}

function toProblem(status: number, body: unknown): Problem {
  if (body && typeof body === "object" && "detail" in body) {
    return body as Problem;
  }
  return {
    type: "about:blank",
    title: `Request failed with ${status}`,
    status,
    detail: typeof body === "string" && body ? body : `Request failed with status ${status}`,
  };
}

/**
 * Strip the success envelope so hooks/pages never see it. A paginated list
 * (`data` is an array with `meta` present) folds meta onto it as one object —
 * `{ results, page, limit, total, totalPages }` — instead of two.
 */
function unwrap<T>(raw: Envelope<unknown>): T {
  const { data, meta } = raw;
  if (meta && Array.isArray(data)) {
    return { results: data, ...meta } as T;
  }
  return data as T;
}

export async function apiFetch<T>(endpoint: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${endpoint}`, {
      ...init,
      credentials: "include", // the session cookie
      headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
    });
  } catch {
    // Network failure (server down, no connection) — not a Response at all, so it
    // must still surface as an ApiError: every caller relies on that shape (e.g. `.fieldError()`).
    throw new ApiError(0, "Network request failed");
  }

  // The global rate limiter's 429 is plain text, the login lockout's is JSON (docs/api.md §1.2) —
  // either way read it as text first.
  if (res.status === 429) {
    const text = await res.text().catch(() => "Too many requests");
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      /* plain text */
    }
    throw new ApiError(429, body);
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !endpoint.startsWith("/auth/")) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    throw new ApiError(res.status, body);
  }
  return unwrap<T>(body as Envelope<unknown>);
}

type QueryOpts<T> = Omit<UseQueryOptions<T, ApiError>, "queryKey" | "queryFn">;
type MutationOpts<TData, TVars> = Omit<UseMutationOptions<TData, ApiError, TVars>, "mutationFn">;

/** GET. `useGetData<Paginated<House>>('/houses', ['houses'])` */
export function useGetData<T>(endpoint: string, key: unknown[], options?: QueryOpts<T>) {
  return useQuery<T, ApiError>({
    queryKey: key,
    queryFn: () => apiFetch<T>(endpoint),
    ...options,
  });
}

/** Shared mutation body — on success refetches everything under `key`'s resource (its first part). The whole key is
 *  too narrow: `["mortality-logs", batchId]` misses useAllRows' `["mortality-logs", "all-rows", …]`, and the list
 *  behind a form stayed as it was. Only what is on screen refetches now; the rest does when next shown. */
function useApiMutation<TData, TVars>(
  method: "POST" | "PATCH" | "DELETE",
  endpoint: string | ((vars: TVars) => string),
  key: unknown[],
  options?: MutationOpts<TData, TVars>
) {
  const queryClient = useQueryClient();
  const { onSuccess, ...rest } = options ?? {};
  const [sendOnce] = useState(() => createSendOnce());

  const mutation = useMutation<TData, ApiError, TVars>({
    mutationFn: (vars) => {
      const url = typeof endpoint === "function" ? endpoint(vars) : endpoint;
      const body = method === "DELETE" ? undefined : JSON.stringify(vars);
      const send = () => apiFetch<TData>(url, { method, body });
      // Only a POST creates something new each time it is sent.
      return method === "POST" ? sendOnce(`${url} ${body ?? ""}`, send) : send();
    },
    onSuccess: (...args) => {
      void queryClient.invalidateQueries({ queryKey: key.slice(0, 1) });
      onSuccess?.(...args);
    },
    ...rest,
  });
  // Same as TanStack's own mutate (mutateAsync + swallow the rejection; onError still fires), but the
  // promise is returned -- so `return x.mutate(...)` from a form's onSubmit keeps RHF's isSubmitting
  // true until the request settles, which is what every submit button's loading state reads.
  const mutate = (...args: Parameters<typeof mutation.mutateAsync>) =>
    mutation.mutateAsync(...args).then(
      () => undefined,
      () => undefined
    );
  return { ...mutation, mutate };
}

/** POST. Pass a function endpoint when the id lives in the path, e.g. `(id) => `/houses/${id}/deactivate`` */
export function usePostData<TData = unknown, TVars = unknown>(
  endpoint: string | ((vars: TVars) => string),
  key: unknown[],
  options?: MutationOpts<TData, TVars>
) {
  return useApiMutation<TData, TVars>("POST", endpoint, key, options);
}

/** PATCH — partial update. */
export function usePatchData<TData = unknown, TVars = unknown>(
  endpoint: string | ((vars: TVars) => string),
  key: unknown[],
  options?: MutationOpts<TData, TVars>
) {
  return useApiMutation<TData, TVars>("PATCH", endpoint, key, options);
}

/** DELETE. `useDelete<null, string>((id) => `/item-organizations/${id}`, ['item-organizations'])` */
export function useDelete<TData = unknown, TVars = unknown>(
  endpoint: string | ((vars: TVars) => string),
  key: unknown[],
  options?: MutationOpts<TData, TVars>
) {
  return useApiMutation<TData, TVars>("DELETE", endpoint, key, options);
}

/**
 * Every row of a list endpoint (all pages), for dropdowns and name lookups -- `limit=100` alone silently
 * dropped house #101, customer #101, item #101… The key starts with the endpoint's resource ("houses"), so the
 * same mutations that refresh `["houses", …]` lists refresh this too; the same endpoint anywhere shares one cache.
 * ponytail: sequential page fetches (rate limiter); a server-side search endpoint if lists reach the thousands.
 */
export function useAllRows<T extends { id: string }>(
  endpoint: string,
  options?: Omit<UseQueryOptions<Paginated<T>, ApiError>, "queryKey" | "queryFn">
) {
  const resource = endpoint.replace(/^\//, "").split(/[/?]/)[0];
  return useQuery<Paginated<T>, ApiError>({
    queryKey: [resource, "all-rows", endpoint],
    queryFn: () => fetchAllPages<T>(endpoint, (url) => apiFetch<Paginated<T>>(url)),
    // Pickers mount on every form open; a minute of freshness keeps that from refetching every page each time.
    staleTime: 60_000,
    ...options,
  });
}
