"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { catalogFromCsv, catalogToCsv } from "@/lib/csv";
import { normalizeCatalog, releaseTotal } from "@/lib/normalize";
import type { Catalog, Platform, ReleaseCount } from "@/lib/types";

type SortKey = "title" | "releaseDate" | "spotify" | "apple" | "youtube" | "total";

const numberFormat = new Intl.NumberFormat("en-US");

export function CatalogBoard({ initial }: { initial: Catalog }) {
  const [catalog, setCatalog] = useState(initial);
  const [session, setSession] = useState("");
  const [showSession, setShowSession] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("total");
  const [sortAsc, setSortAsc] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = catalog.releases.filter((release) => {
      if (!needle) return true;
      const haystack = [
        release.title,
        release.type,
        release.upc,
        ...release.tracks.flatMap((track) => [track.title, track.isrc]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
    const direction = sortAsc ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const left = sortValue(a, sortKey);
      const right = sortValue(b, sortKey);
      if (typeof left === "string" || typeof right === "string") {
        return String(left).localeCompare(String(right)) * direction;
      }
      return (left - right) * direction;
    });
  }, [catalog.releases, query, sortAsc, sortKey]);

  const totals = useMemo(() => sumPlatforms(rows), [rows]);

  async function onConnect(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/catalog", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session }),
      });
      const body = (await response.json()) as Catalog & { error?: string };
      if (!response.ok) {
        setError(body.error ?? "UnitedMasters didn't return a catalog.");
        return;
      }
      setCatalog(body);
      setSession("");
      setOpenId(null);
    } catch {
      setError("The pull didn't finish. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  function onImport() {
    setImportError(null);
    const text = importText.trim();
    if (!text) {
      setImportError("Paste JSON from Insights, or a CSV from Wallet.");
      return;
    }
    try {
      const releases = text.startsWith("{") || text.startsWith("[")
        ? normalizeCatalog(JSON.parse(text) as unknown)
        : catalogFromCsv(text);
      if (releases.length === 0) {
        setImportError("That file didn't include Spotify, Apple Music, or YouTube stream counts.");
        return;
      }
      setError(null);
      setCatalog({
        source: "import",
        artistName: catalog.source === "sample" ? null : catalog.artistName,
        releases,
        fetchedAt: new Date().toISOString(),
        note: "Imported from the response or statement you pasted. Nothing was sent back to UnitedMasters.",
        warnings: [],
        tried: [],
      });
      setImportText("");
      setOpenId(null);
    } catch {
      setImportError("That wasn't readable JSON or CSV.");
    }
  }

  function onFile(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(String(reader.result ?? ""));
    };
    reader.readAsText(file);
  }

  function download() {
    const blob = new Blob([catalogToCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "stream-ledger.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortAsc((value) => !value);
    else {
      setSortKey(key);
      setSortAsc(key === "title" || key === "releaseDate");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-4 border-b border-border pb-8">
        <p className="font-mono text-xs tracking-[0.22em] text-primary uppercase">
          UnitedMasters
        </p>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <h1 className="font-heading text-4xl tracking-tight sm:text-5xl">Stream Ledger</h1>
            <p className="mt-3 text-base text-muted-foreground sm:text-lg">
              Apple Music and Spotify stream counts for every release on your UnitedMasters
              account, with YouTube alongside them.
            </p>
          </div>
          <Badge variant={catalog.source === "sample" ? "secondary" : "default"}>
            {catalog.source === "sample"
              ? `Sample · ${catalog.artistName ?? "catalog"}`
              : catalog.source === "import"
                ? "Imported"
                : catalog.artistName ?? "Your catalog"}
          </Badge>
        </div>
      </header>

      {catalog.source === "sample" ? (
        <p className="rounded-xl bg-primary/15 px-4 py-3 text-sm text-foreground">
          {catalog.note}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Read your account</CardTitle>
              <CardDescription>
                UnitedMasters has no public catalog API. This uses the session cookie from a
                browser where you are already logged in, sends it only to UnitedMasters, and
                does not save it.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form className="flex flex-col gap-3" onSubmit={onConnect}>
                <label className="flex flex-col gap-1.5 text-sm" htmlFor="session">
                  Session cookie
                  <Input
                    id="session"
                    name="session"
                    type={showSession ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    value={session}
                    placeholder="Paste the session value"
                    onChange={(event) => setSession(event.target.value)}
                    aria-invalid={error ? true : undefined}
                    className="h-10"
                  />
                </label>
                <button
                  type="button"
                  className="self-start text-xs text-muted-foreground underline-offset-4 hover:underline"
                  onClick={() => setShowSession((value) => !value)}
                >
                  {showSession ? "Hide cookie" : "Show cookie"}
                </button>
                <Button type="submit" disabled={loading || session.trim().length === 0} className="h-10">
                  {loading ? "Reading Insights…" : "Load catalog"}
                </Button>
                {error ? (
                  <p className="text-sm text-destructive" role="alert">
                    {error}
                  </p>
                ) : null}
              </form>
              <details className="mt-4 text-sm text-muted-foreground">
                <summary className="cursor-pointer text-foreground">Where to copy the cookie</summary>
                <ol className="mt-3 list-decimal space-y-2 pl-4">
                  <li>Log in at unitedmasters.com and leave that tab open.</li>
                  <li>
                    Open developer tools. In Chrome, go to Application, then Cookies, then
                    https://unitedmasters.com. In Firefox, go to Storage, then Cookies.
                  </li>
                  <li>Copy the value of the cookie named session. Not the whole cookie list.</li>
                  <li>
                    Counts trail the stores by about 2–3 days. Streams from before a release was
                    delivered through UnitedMasters are not in Insights.
                  </li>
                </ol>
                <p className="mt-3">
                  Treat the cookie like a password. Keep this page to yourself.
                </p>
              </details>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Paste a report</CardTitle>
              <CardDescription>
                If the account read comes back empty, paste the Insights network response or a
                Wallet CSV. That import stays in this browser.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Textarea
                value={importText}
                onChange={(event) => setImportText(event.target.value)}
                placeholder='{"releases":[{"title":"…","spotify_streams":1200}]}'
                className="min-h-28 font-mono text-xs"
                aria-label="Insights JSON or Wallet CSV"
              />
              <Input
                type="file"
                accept=".csv,.json,text/csv,application/json"
                aria-label="Upload a CSV or JSON file"
                onChange={(event) => onFile(event.target.files?.[0])}
                className="h-10"
              />
              <Button type="button" variant="secondary" className="h-10" onClick={onImport}>
                Import rows
              </Button>
              {importError ? (
                <p className="text-sm text-destructive" role="alert">
                  {importError}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <section className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Releases" value={numberFormat.format(rows.length)} />
            <Stat label="Spotify" value={formatMaybe(totals.spotify)} accent="bg-chart-1" />
            <Stat label="Apple Music" value={formatMaybe(totals.apple)} accent="bg-chart-2" />
            <Stat label="YouTube" value={formatMaybe(totals.youtube)} accent="bg-chart-3" />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search releases, tracks, ISRC"
              aria-label="Search releases"
              className="h-10 sm:max-w-sm"
            />
            <Button type="button" variant="outline" className="h-10" onClick={download} disabled={rows.length === 0}>
              Download CSV
            </Button>
          </div>

          <p className="text-sm text-muted-foreground">
            {catalog.artistName ? `${catalog.artistName}. ` : ""}
            {catalog.note} {formatWhen(catalog.fetchedAt)}
          </p>
          {catalog.warnings.length > 0 ? (
            <ul className="text-sm text-muted-foreground">
              {catalog.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}

          {rows.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>No releases in this view</CardTitle>
                <CardDescription>
                  {catalog.releases.length === 0
                    ? "Nothing with Spotify, Apple Music, or YouTube counts came back. Paste the Insights response, or download a Wallet CSV and import it."
                    : "Nothing matches that search."}
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        <SortButton label="Release" active={sortKey === "title"} asc={sortAsc} onClick={() => toggleSort("title")} />
                      </TableHead>
                      <TableHead>
                        <SortButton label="Date" active={sortKey === "releaseDate"} asc={sortAsc} onClick={() => toggleSort("releaseDate")} />
                      </TableHead>
                      <TableHead className="text-right">
                        <SortButton label="Spotify" active={sortKey === "spotify"} asc={sortAsc} onClick={() => toggleSort("spotify")} align="right" />
                      </TableHead>
                      <TableHead className="text-right">
                        <SortButton label="Apple Music" active={sortKey === "apple"} asc={sortAsc} onClick={() => toggleSort("apple")} align="right" />
                      </TableHead>
                      <TableHead className="text-right">
                        <SortButton label="YouTube" active={sortKey === "youtube"} asc={sortAsc} onClick={() => toggleSort("youtube")} align="right" />
                      </TableHead>
                      <TableHead className="text-right">
                        <SortButton label="Total" active={sortKey === "total"} asc={sortAsc} onClick={() => toggleSort("total")} align="right" />
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((release) => (
                      <ReleaseRows
                        key={release.id}
                        release={release}
                        open={openId === release.id}
                        onToggle={() => setOpenId(openId === release.id ? null : release.id)}
                      />
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className="flex flex-col gap-3 md:hidden">
                {rows.map((release) => (
                  <li key={release.id}>
                    <Card size="sm">
                      <CardHeader>
                        <CardTitle>{release.title}</CardTitle>
                        <CardDescription>
                          {[release.type, formatDate(release.releaseDate)].filter(Boolean).join(" · ")}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="grid grid-cols-2 gap-2 font-mono text-sm">
                        <MobileCount label="Spotify" value={release.spotify} />
                        <MobileCount label="Apple Music" value={release.apple} />
                        <MobileCount label="YouTube" value={release.youtube} />
                        <MobileCount label="Total" value={releaseTotal(release)} />
                      </CardContent>
                    </Card>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <span className="flex items-center gap-2 text-xs tracking-wide text-muted-foreground uppercase">
          {accent ? <span className={`size-1.5 rounded-full ${accent}`} /> : null}
          {label}
        </span>
        <span className="font-mono text-xl text-foreground">{value}</span>
      </CardContent>
    </Card>
  );
}

function SortButton({
  label,
  active,
  asc,
  onClick,
  align = "left",
}: {
  label: string;
  active: boolean;
  asc: boolean;
  onClick: () => void;
  align?: "left" | "right";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 ${align === "right" ? "ml-auto" : ""}`}
    >
      {label}
      <span className="text-muted-foreground" aria-hidden>
        {active ? (asc ? "↑" : "↓") : ""}
      </span>
    </button>
  );
}

function ReleaseRows({
  release,
  open,
  onToggle,
}: {
  release: ReleaseCount;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <TableRow>
        <TableCell>
          <div className="flex flex-col gap-0.5">
            <span className="font-medium">{release.title}</span>
            <span className="text-xs text-muted-foreground">
              {release.type ?? "Release"}
              {release.tracks.length > 1 ? ` · ${release.tracks.length} tracks` : ""}
            </span>
            {release.tracks.length > 0 ? (
              <button
                type="button"
                className="self-start text-xs text-primary underline-offset-4 hover:underline"
                onClick={onToggle}
                aria-expanded={open}
              >
                {open ? "Hide tracks" : "Show tracks"}
              </button>
            ) : null}
          </div>
        </TableCell>
        <TableCell className="text-muted-foreground">{formatDate(release.releaseDate)}</TableCell>
        <CountCell value={release.spotify} />
        <CountCell value={release.apple} />
        <CountCell value={release.youtube} />
        <TableCell className="text-right font-mono font-medium">{numberFormat.format(releaseTotal(release))}</TableCell>
      </TableRow>
      {open
        ? release.tracks.map((track) => (
            <TableRow key={`${release.id}-${track.isrc ?? track.title}`} className="bg-muted/40">
              <TableCell className="pl-8 text-muted-foreground">
                {track.title}
                {track.isrc ? <span className="mt-0.5 block font-mono text-[11px]">{track.isrc}</span> : null}
              </TableCell>
              <TableCell />
              <CountCell value={track.spotify} />
              <CountCell value={track.apple} />
              <CountCell value={track.youtube} />
              <TableCell className="text-right font-mono text-muted-foreground">
                {numberFormat.format(releaseTotal(track))}
              </TableCell>
            </TableRow>
          ))
        : null}
    </>
  );
}

function CountCell({ value }: { value: number | null }) {
  return (
    <TableCell className="text-right font-mono">
      {value == null ? <span className="text-muted-foreground">—</span> : numberFormat.format(value)}
    </TableCell>
  );
}

function MobileCount({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-col">
      <span className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</span>
      <span>{value == null ? "—" : numberFormat.format(value)}</span>
    </div>
  );
}

function sumPlatforms(releases: ReleaseCount[]) {
  const totals: Record<Platform, number | null> = { spotify: null, apple: null, youtube: null };
  for (const platform of ["spotify", "apple", "youtube"] as const) {
    const values = releases.map((release) => release[platform]).filter((value): value is number => value != null);
    totals[platform] = values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  }
  return totals;
}

function sortValue(release: ReleaseCount, key: SortKey): string | number {
  if (key === "title") return release.title;
  if (key === "releaseDate") return release.releaseDate ?? "";
  if (key === "total") return releaseTotal(release);
  return release[key] ?? -1;
}

function formatMaybe(value: number | null): string {
  return value == null ? "—" : numberFormat.format(value);
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const formatted = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  }).format(date);
  return `Updated ${formatted} ET.`;
}
