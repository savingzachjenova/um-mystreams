"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Catalog } from "@/lib/types";

export function SignInForm({ onCatalog }: { onCatalog: (catalog: Catalog) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setEmail("");
    } catch {
      setError("The sign-in didn't finish. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      <label className="flex flex-col gap-1.5 text-sm" htmlFor="um-email">
        UnitedMasters email
        <Input
          id="um-email"
          name="email"
          type="email"
          autoComplete="username"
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
        {loading ? "Reading charts…" : "Get my streams"}
      </Button>
      <p className="text-xs text-muted-foreground">
        {loading
          ? "Opening that UnitedMasters account and reading each live song. This usually takes under a minute."
          : "Use your own UnitedMasters login. The password is sent only to UnitedMasters and is not saved."}
      </p>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
