import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { queryOptions, useQuery as useReactQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Endpoint } from "./api";
import type { Account } from "./models";

export type FunctionReturnType<E> = E extends Endpoint<infer _Args, infer Result> ? Result : never;
type Session = { user: Account | null; binding: string };

const SESSION_FREE = new Set(["session", "session/admin", "session/login", "session/register", "session/verify",
  "session/resend", "session/recover", "session/reset", "settings", "books", "books/detail", "authors", "authors/detail"]);
const AUTH_CHANGE_KEY = "kp-book:auth-changed:v1";
let binding: string | undefined;
let bindingRequest: Promise<string> | undefined;
let changing = false;

function reloadForSession() {
  if (typeof window === "undefined" || changing) return;
  changing = true;
  window.location.reload();
}

const channel = typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
  ? new BroadcastChannel(AUTH_CHANGE_KEY) : undefined;
channel?.addEventListener("message", reloadForSession);
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => { if (event.key === AUTH_CHANGE_KEY) reloadForSession(); });
}

function announceSessionChange() {
  channel?.postMessage("changed");
  try { localStorage.setItem(AUTH_CHANGE_KEY, crypto.randomUUID()); } catch { /* BroadcastChannel is also used. */ }
}

function observeSession(session: Session) {
  if (binding !== undefined && binding !== session.binding) {
    reloadForSession();
    throw new Error("Your account session changed.");
  }
  binding = session.binding;
  return session.binding;
}

export function currentSessionBinding() { return binding; }

class RequestError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}

async function responseData<Result>(response: Response): Promise<Result> {
  const data = await response.json().catch(() => ({ error: "The request could not be completed." }));
  if (!response.ok) throw new RequestError(data.error || "Request failed", response.status, data.code);
  return data as Result;
}

function lookupBinding(): Promise<string> {
  if (binding !== undefined) return Promise.resolve(binding);
  bindingRequest ??= fetch("/api/local/session", { cache: "no-store" })
    .then(responseData<Session>).then(observeSession).finally(() => { bindingRequest = undefined; });
  return bindingRequest;
}

function needsSession(path: string) { return !SESSION_FREE.has(path.split("?")[0]); }

export async function request<Result>(path: string, options?: RequestInit, expectedBinding?: string): Promise<Result> {
  const endpoint = path.split("?")[0];
  const headers = new Headers(options?.headers);
  if (needsSession(endpoint)) {
    if (changing) throw new Error("Your account session changed.");
    headers.set("X-KP-Session", expectedBinding ?? await lookupBinding());
  }
  let result: Result;
  try {
    result = await responseData<Result>(await fetch(`/api/local/${path}`, { ...options, headers }));
  } catch (error) {
    if (error instanceof RequestError && error.code === "SESSION_CHANGED") reloadForSession();
    throw error;
  }
  if (endpoint === "session") observeSession(result as Session);
  if (["session/admin", "session/login", "session/logout"].includes(endpoint)) {
    changing = true;
    announceSessionChange();
  } else if (["session/reset", "session/verify"].includes(endpoint)) announceSessionChange();
  return result;
}

export function localQuery<Args, Result>(endpoint: Endpoint<Args, Result>, args: Args) {
  const expected = needsSession(endpoint.path) ? binding : undefined;
  const queryKey = needsSession(endpoint.path)
    ? ["kp", endpoint.path, args, expected ?? "initial-session"] : ["kp", endpoint.path, args];
  return queryOptions({
    queryKey,
    queryFn: ({ signal }) => request<Result>(`${endpoint.path}?args=${encodeURIComponent(JSON.stringify(args))}`, { signal }, expected),
  });
}

export function useQuery<Args, Result>(endpoint: Endpoint<Args, Result>, args: Args | "skip") {
  return useReactQuery({
    ...localQuery(endpoint, args as Args),
    enabled: args !== "skip",
    throwOnError: true,
    refetchInterval: endpoint.path === "reader/book" || endpoint.path.startsWith("payments/") ||
      endpoint.path === "admin/orders" ? 5000 : false,
  }).data;
}

let stepUp: { promise: Promise<void>; complete: () => void; cancel: () => void } | null = null;
const stepUpListeners = new Set<() => void>();
function notifyStepUp() { stepUpListeners.forEach((listener) => listener()); }
function requestStepUp() {
  if (stepUp) return stepUp.promise;
  let complete!: () => void;
  let cancel!: () => void;
  const promise = new Promise<void>((resolve, reject) => { complete = resolve; cancel = () => reject(new Error("Administrator verification cancelled.")); });
  stepUp = { promise, complete, cancel };
  notifyStepUp();
  return promise;
}
export function finishStepUp(verified: boolean) {
  const pending = stepUp;
  stepUp = null;
  notifyStepUp();
  if (verified) pending?.complete();
  else pending?.cancel();
}
function subscribeStepUp(listener: () => void) {
  stepUpListeners.add(listener);
  return () => { stepUpListeners.delete(listener); };
}
export function useStepUpPending() { return useSyncExternalStore(subscribeStepUp, () => Boolean(stepUp), () => false); }

export function useMutation<Args, Result>(endpoint: Endpoint<Args, Result>) {
  const queryClient = useQueryClient();
  const expected = binding;
  return useCallback(async (args: Args) => {
    const submit = () => post<Result>(endpoint.path, args, undefined, expected);
    let result: Result;
    try { result = await submit(); }
    catch (error) {
      if (!(error instanceof RequestError) || error.status !== 428 || !endpoint.path.startsWith("admin/")) throw error;
      await requestStepUp();
      result = await submit();
    }
    if (endpoint.path === "library/progress") {
      void queryClient.invalidateQueries({ queryKey: ["kp", "library"] });
    } else if (!["admin/books/pages/begin", "admin/books/pages/add"].includes(endpoint.path)) {
      void queryClient.invalidateQueries({ queryKey: ["kp"] });
    }
    return result;
  }, [endpoint, queryClient, expected]);
}

export function post<Result = unknown>(path: string, data: unknown, options?: Pick<RequestInit, "keepalive">, expectedBinding?: string) {
  return request<Result>(path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), ...options,
  }, expectedBinding);
}

export function useAuth() {
  const client = useQueryClient();
  const session = useReactQuery({ ...localQuery(api.session, {}), staleTime: 0, refetchInterval: 30_000,
    refetchOnWindowFocus: "always" });
  const signOut = useCallback(async () => {
    await post("session/logout", {}, undefined, session.data?.binding);
    await client.cancelQueries({ queryKey: ["kp"] });
    client.clear();
    window.location.assign("/");
  }, [client, session.data?.binding]);
  return { user: session.data?.user ?? null, loading: session.isPending, signOut };
}

export function useLocalAuth() {
  const { user, loading } = useAuth();
  return { isAuthenticated: user !== null, isLoading: loading };
}

export function Authenticated({ children }: { children: ReactNode }) {
  return useLocalAuth().isAuthenticated ? children : null;
}

export function AuthLoading({ children }: { children: ReactNode }) {
  return useLocalAuth().isLoading ? children : null;
}
