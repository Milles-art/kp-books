import { useEffect, useState, type FormEvent } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import Logo from "@/components/logo";
import ThemeToggle from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { post } from "@/lib/local-client";
import { errorMessage } from "@/lib/errors";

const Mode = z.enum(["login", "register", "resend", "recover", "verify", "reset"]);
type Mode = z.infer<typeof Mode>;

export const Route = createFileRoute("/auth/sign-in")({
  validateSearch: z.object({ returnTo: z.string().optional(), admin: z.boolean().optional(), mode: Mode.optional() }),
  head: () => ({ meta: [{ title: "Sign in | KP Book" }, { name: "referrer", content: "no-referrer" }] }),
  component: SignIn,
});

function safeReturnTo(path: string | undefined, fallback: string) {
  if (!path?.startsWith("/")) return fallback;
  try {
    const url = new URL(path, window.location.origin);
    if (url.origin === window.location.origin && !url.pathname.startsWith("/auth/") && !url.pathname.startsWith("//")) return url.href;
  } catch { /* Fall back to the bookstore. */ }
  return fallback;
}

function emailedLink() {
  const fields = new URLSearchParams(window.location.hash.slice(1));
  const mode = fields.get("mode");
  const token = fields.get("token");
  if ((mode === "verify" || mode === "reset") && token && /^[a-f0-9]{64}$/.test(token)) return { mode, token } as const;
  return null;
}

const TITLES: Record<Mode, string> = {
  login: "Sign in", register: "Create account", resend: "Verify email", recover: "Recover password", verify: "Verify email", reset: "Reset password",
};
const DESCRIPTION: Partial<Record<Mode, string>> = {
  register: "Enter your name and email. We will send a secure link to verify your email and set your password.",
  resend: "Request a new verification link for your email.",
  recover: "Request a secure password-reset link.",
  verify: "Set a new password to confirm ownership of your email.",
  reset: "Choose a new password for your reader account.",
};

function SignIn() {
  const search = Route.useSearch();
  const admin = search.admin || /^\/admin(?:\/|$)/.test(search.returnTo ?? "");
  const [link] = useState(emailedLink);
  const [mode, setMode] = useState<Mode>(() => admin ? "login" : link?.mode ?? (search.mode === "verify" || search.mode === "reset" ? "resend" : search.mode ?? "login"));
  const [token, setToken] = useState<string | null>(link?.token ?? null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (link) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, [link]);

  function switchMode(next: Mode) {
    setError("");
    setNotice("");
    setMode(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const activeMode = admin ? "login" : mode;
      const endpoint = admin ? "session/admin" : `session/${activeMode}`;
      const payload = activeMode === "verify" || activeMode === "reset" ? { ...data, token } : data;
      const reply = await post<{ ok: boolean; message?: string }>(endpoint, payload);
      if (activeMode === "login") {
        window.location.assign(safeReturnTo(search.returnTo, admin ? "/admin" : "/"));
        return;
      }
      setToken(null);
      setMode("login");
      setNotice(reply?.message ?? "Request received. Check your email.");
    } catch (cause) {
      setError(errorMessage(cause, "Authentication failed"));
    } finally {
      setBusy(false);
    }
  }

  const usesToken = !admin && (mode === "verify" || mode === "reset");
  const hasPassword = admin || mode === "login" || usesToken;
  const title = admin ? "Admin sign in" : TITLES[mode];
  return (
    <>
      <header className="mx-auto flex h-20 max-w-[1400px] items-center justify-between px-5">
        <Logo />
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-md px-5 py-12">
        <form key={mode} onSubmit={submit} className="space-y-5 rounded-3xl border border-border bg-card p-7">
          <h1 className="font-display text-5xl uppercase">{title}</h1>
          {!admin && DESCRIPTION[mode] && <p className="text-sm text-muted-foreground">{DESCRIPTION[mode]}</p>}
          {!admin && mode === "register" && (
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>Name</span>
              <Input name="name" autoComplete="name" maxLength={100} required />
            </label>
          )}
          {!usesToken && (
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>{admin ? "Username" : "Email"}</span>
              <Input key={String(admin)} name={admin ? "username" : "email"} type={admin ? "text" : "email"} autoComplete="username" maxLength={254} required />
            </label>
          )}
          {hasPassword && (
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>{usesToken ? "New password" : "Password"}</span>
              <Input name="password" type="password" autoComplete={usesToken ? "new-password" : "current-password"} minLength={usesToken ? 15 : undefined} maxLength={128} required />
              {usesToken && <span className="block text-xs text-muted-foreground">Choose a unique password of at least 15 characters.</span>}
            </label>
          )}
          {admin && (
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>Authenticator code</span>
              <Input name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
            </label>
          )}
          {notice && <p role="status" className="text-sm text-primary">{notice}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" variant="pill" size="xl" className="w-full" disabled={busy || (usesToken && !token)}>
            {busy ? "Please wait…" : mode === "register" || mode === "resend" || mode === "recover" ? "Send secure link" : title}
          </Button>
          {!admin && mode === "login" && (
            <div className="flex flex-col gap-1">
              <Button type="button" variant="ghost" className="w-full" onClick={() => switchMode("register")}>Create a reader account</Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => switchMode("recover")}>Forgot password?</Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => switchMode("resend")}>Request email verification</Button>
            </div>
          )}
          {!admin && mode !== "login" && (
            <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => { setToken(null); switchMode("login"); }}>Back to sign in</Button>
          )}
          <Link to={admin ? "/" : "/auth/sign-in"} search={admin ? undefined : { admin: true }} className="block text-center text-sm font-semibold text-muted-foreground hover:underline">
            {admin ? "Back to the shelf" : "Admin sign in"}
          </Link>
        </form>
      </main>
    </>
  );
}
