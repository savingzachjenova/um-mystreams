"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Catalog } from "@/lib/types";

export function SignInDialog({
  open,
  onOpenChange,
  onCatalog,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCatalog: (catalog: Catalog) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) setError(null);
  }, [open]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const submittedPassword = password;
    setPassword("");
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/catalog", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password: submittedPassword }),
        signal: AbortSignal.timeout(90_000),
      });
      const body = (await response.json()) as Catalog & { error?: string };
      if (!response.ok) {
        setError(body.error ?? "UnitedMasters didn't return a catalog.");
        return;
      }
      onCatalog(body);
      onOpenChange(false);
    } catch {
      setError("The sign-in didn't finish. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!loading) onOpenChange(next);
      }}
      disablePointerDismissal={loading}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/70" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[min(calc(100vw-2rem),26rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl bg-popover p-6 text-popover-foreground ring-1 ring-foreground/10 outline-none">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="font-heading text-2xl tracking-tight">
                Sign in
              </Dialog.Title>
              <Dialog.Description className="mt-2 text-sm text-muted-foreground">
                Use the email and password for your UnitedMasters account. Live songs are loaded
                from the all-time chart. The password is used once and is not saved.
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Close"
              disabled={loading}
              className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
            >
              Close
            </Dialog.Close>
          </div>
          <form className="flex flex-col gap-3" onSubmit={onSubmit}>
            <label className="flex flex-col gap-1.5 text-sm" htmlFor="um-email">
              Email
              <Input
                id="um-email"
                name="email"
                type="email"
                autoComplete="username"
                autoFocus
                required
                value={email}
                disabled={loading}
                placeholder="you@example.com"
                onChange={(event) => setEmail(event.target.value)}
                className="h-10"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm" htmlFor="um-password">
              Password
              <Input
                id="um-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                disabled={loading}
                onChange={(event) => setPassword(event.target.value)}
                className="h-10"
              />
            </label>
            <button
              type="button"
              className="self-start text-xs text-muted-foreground underline-offset-4 hover:underline"
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? "Hide password" : "Show password"}
            </button>
            <Button type="submit" disabled={loading || email.trim() === "" || password.length === 0} className="h-10">
              {loading ? "Signing in…" : "Load my streams"}
            </Button>
            <p className="text-xs text-muted-foreground">
              {loading
                ? "Signing in to UnitedMasters. This can take about half a minute."
                : "Apple Music, Spotify, and YouTube counts load after the sign-in."}
            </p>
            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
