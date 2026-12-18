import { useState, type FormEvent } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { finishStepUp, post, useStepUpPending } from "@/lib/local-client";
import { errorMessage } from "@/lib/errors";

function VerificationForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await post("session/step-up", values);
      finishStepUp(true);
    } catch (cause) {
      setError(errorMessage(cause, "Could not verify the administrator."));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) finishStepUp(false); }}>
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>Confirm administrator identity</DialogTitle>
          <DialogDescription>Verify your password and authenticator code to continue.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <label className="grid gap-1.5 text-sm font-semibold">Password
            <Input name="password" type="password" autoComplete="current-password" required maxLength={128} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Authenticator code
            <Input name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6} />
          </label>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => finishStepUp(false)}>Cancel</Button>
            <Button type="submit" variant="forest" disabled={busy}>{busy ? "Verifying…" : "Verify"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminStepUp() {
  return useStepUpPending() ? <VerificationForm /> : null;
}
