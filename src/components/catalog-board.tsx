"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SignInForm } from "@/components/sign-in-form";
import { Button } from "@/components/ui/button";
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
type Panel = "none" | "signin" | "import";

const numberFormat = new Intl.NumberFormat("en-US");

export function CatalogBoard({ initial }: { initial: Catalog }) {
  const [catalog, setCatalog] = useState(initial);
  const [formKey, setFormKey] = useState(0);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("total");
  const [sortAsc, setSortAsc] = useState(false);
  const [openIds, setOpenIds] = useState<Set<string>>(() => multiTrackIds(initial.releases));
  const [panel, setPanel] = useState<Panel>("none");
  const dialogRef = useRef<HTMLDialogElement>(null);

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
  const pageTitle =
    catalog.source === "unitedmasters"
      ? catalog.artistName ?? "Your catalog"
      : catalog.source === "import"
        ? "Imported catalog"
        : "Catalog";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (panel === "none") {
      if (dialog.open) dialog.close();
      return;
    }
    if (!dialog.open) dialog.showModal();
  }, [panel]);

  function startOver() {
    setCatalog(initial);
    setQuery("");
    setOpenIds(multiTrackIds(initial.releases));
    setFormKey((value) => value + 1);
    setPanel("signin");
  }

  function toggleTracks(id: string) {
    setOpenIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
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
      setOpenIds(multiTrackIds(releases));
      setPanel("none");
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
    <div className="flex min-h-full w-full">
      <aside className="sticky top-0 hidden h-dvh w-[250px] shrink-0 flex-col border-r border-border bg-sidebar px-4 py-5 lg:flex">
        <div className="flex flex-col gap-1 px-2 pb-6">
          <p className="text-[11px] font-medium tracking-[0.16em] text-muted-foreground uppercase">
            UnitedMasters
          </p>
          <p className="font-heading text-[22px] leading-tight font-semibold tracking-[-0.02em] text-foreground">
            Stream Ledger
          </p>
        </div>
        <nav className="flex flex-col gap-1" aria-label="Primary">
          <span className="rounded-lg bg-secondary px-3 py-2 text-sm font-semibold text-foreground">
            Catalog
          </span>
          <button
            type="button"
            className="rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => setPanel("signin")}
          >
            {catalog.source === "unitedmasters" ? "Switch account" : "Sign in"}
          </button>
          <button
            type="button"
            className="rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => setPanel("import")}
          >
            Import file
          </button>
        </nav>
        <p className="mt-auto px-2 pt-8 text-xs leading-relaxed text-muted-foreground">
          Counts trail stores by about 2–3 days.
        </p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-border bg-card/80 px-4 py-5 backdrop-blur-sm sm:px-8">
          <div className="min-w-0">
            <div className="mb-2 lg:hidden">
              <p className="font-heading text-lg font-semibold tracking-[-0.02em]">Stream Ledger</p>
            </div>
            <h1 className="font-heading text-[28px] leading-[34px] font-medium tracking-[-0.72px] text-foreground">
              {pageTitle}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {catalog.source === "sample"
                ? `Example catalog. ${formatWhen(catalog.fetchedAt)}`
                : catalog.source === "import"
                  ? `Imported catalog. ${formatWhen(catalog.fetchedAt)}`
                  : formatWhen(catalog.fetchedAt)}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {catalog.source === "unitedmasters" ? (
              <Button type="button" variant="outline" className="h-8 rounded-xl px-3" onClick={startOver}>
                Check another account
              </Button>
            ) : (
              <Button
                type="button"
                className="h-8 rounded-xl px-3 font-semibold"
                onClick={() => setPanel("signin")}
              >
                Get my streams
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="h-8 rounded-xl px-3"
              onClick={() => setPanel("import")}
            >
              Import
            </Button>
          </div>
        </header>

        <div className="flex flex-1 flex-col gap-5 px-4 py-5 sm:px-8 sm:py-6">
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Platform totals">
            <MetricCard label="Releases" value={numberFormat.format(rows.length)} />
            <MetricCard label="Spotify" value={formatMaybe(totals.spotify)} accent="bg-chart-1" />
            <MetricCard label="Apple Music" value={formatMaybe(totals.apple)} accent="bg-chart-2" />
            <MetricCard label="YouTube" value={formatMaybe(totals.youtube)} accent="bg-chart-3" />
          </section>

          {catalog.warnings.length > 0 ? (
            <ul className="rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              {catalog.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}

          <section className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-foreground">
                  {numberFormat.format(rows.length)} {rows.length === 1 ? "release" : "releases"}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search releases, tracks, ISRC"
                  aria-label="Search releases"
                  className="h-8 rounded-xl border-transparent bg-secondary text-base sm:w-64 sm:text-sm"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 rounded-xl px-3"
                  onClick={download}
                  disabled={rows.length === 0}
                >
                  Download CSV
                </Button>
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                <p className="font-heading text-xl font-bold tracking-[-0.16px] text-foreground">
                  No releases in this view
                </p>
                <p className="max-w-md text-sm text-muted-foreground">
                  {catalog.releases.length === 0
                    ? "Sign in to load live songs, or import an Insights JSON / Wallet CSV."
                    : "Nothing matches that search."}
                </p>
                <div className="flex gap-2">
                  <Button type="button" className="h-8 rounded-xl px-3" onClick={() => setPanel("signin")}>
                    Get my streams
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-8 rounded-xl px-3"
                    onClick={() => setPanel("import")}
                  >
                    Import
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead
                          aria-sort={
                            sortKey === "title" ? (sortAsc ? "ascending" : "descending") : undefined
                          }
                        >
                          <SortButton
                            label="Release"
                            active={sortKey === "title"}
                            asc={sortAsc}
                            onClick={() => toggleSort("title")}
                          />
                        </TableHead>
                        <TableHead
                          aria-sort={
                            sortKey === "releaseDate"
                              ? sortAsc
                                ? "ascending"
                                : "descending"
                              : undefined
                          }
                        >
                          <SortButton
                            label="Date"
                            active={sortKey === "releaseDate"}
                            asc={sortAsc}
                            onClick={() => toggleSort("releaseDate")}
                          />
                        </TableHead>
                        <TableHead
                          className="text-right"
                          aria-sort={
                            sortKey === "spotify" ? (sortAsc ? "ascending" : "descending") : undefined
                          }
                        >
                          <SortButton
                            label="Spotify"
                            active={sortKey === "spotify"}
                            asc={sortAsc}
                            onClick={() => toggleSort("spotify")}
                            align="right"
                          />
                        </TableHead>
                        <TableHead
                          className="text-right"
                          aria-sort={
                            sortKey === "apple" ? (sortAsc ? "ascending" : "descending") : undefined
                          }
                        >
                          <SortButton
                            label="Apple Music"
                            active={sortKey === "apple"}
                            asc={sortAsc}
                            onClick={() => toggleSort("apple")}
                            align="right"
                          />
                        </TableHead>
                        <TableHead
                          className="text-right"
                          aria-sort={
                            sortKey === "youtube" ? (sortAsc ? "ascending" : "descending") : undefined
                          }
                        >
                          <SortButton
                            label="YouTube"
                            active={sortKey === "youtube"}
                            asc={sortAsc}
                            onClick={() => toggleSort("youtube")}
                            align="right"
                          />
                        </TableHead>
                        <TableHead
                          className="text-right"
                          aria-sort={
                            sortKey === "total" ? (sortAsc ? "ascending" : "descending") : undefined
                          }
                        >
                          <SortButton
                            label="Total"
                            active={sortKey === "total"}
                            asc={sortAsc}
                            onClick={() => toggleSort("total")}
                            align="right"
                          />
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((release) => (
                        <ReleaseRows
                          key={release.id}
                          release={release}
                          open={openIds.has(release.id)}
                          onToggle={() => toggleTracks(release.id)}
                        />
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <ul className="flex flex-col divide-y divide-border md:hidden">
                  {rows.map((release) => {
                    const open = openIds.has(release.id);
                    return (
                      <li key={release.id} className="px-4 py-4">
                        <div className="flex flex-col gap-3">
                          <div>
                            <p className="font-medium text-foreground">{release.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {[release.type, formatDate(release.releaseDate)].filter(Boolean).join(" · ")}
                              {release.tracks.length > 1 ? ` · ${release.tracks.length} songs` : ""}
                            </p>
                          </div>
                          <div className="grid grid-cols-2 gap-2 font-mono text-sm">
                            <MobileCount label="Spotify" value={release.spotify} />
                            <MobileCount label="Apple Music" value={release.apple} />
                            <MobileCount label="YouTube" value={release.youtube} />
                            <MobileCount label="Project total" value={releaseTotal(release)} />
                          </div>
                          {release.tracks.length > 1 ? (
                            <>
                              <button
                                type="button"
                                className="self-start text-xs font-medium text-foreground underline-offset-4 hover:underline"
                                onClick={() => toggleTracks(release.id)}
                                aria-expanded={open}
                              >
                                {open ? "Hide songs" : "Show songs"}
                              </button>
                              {open ? (
                                <ul className="flex flex-col gap-3 border-t border-border pt-3">
                                  {release.tracks.map((track) => (
                                    <li
                                      key={`${release.id}-${track.isrc ?? track.title}`}
                                      className="grid grid-cols-2 gap-2 font-mono text-sm"
                                    >
                                      <div className="col-span-2 text-sm text-muted-foreground">
                                        {track.title}
                                        {track.isrc ? (
                                          <span className="mt-0.5 block font-mono text-[11px]">{track.isrc}</span>
                                        ) : null}
                                      </div>
                                      <MobileCount label="Spotify" value={track.spotify} />
                                      <MobileCount label="Apple Music" value={track.apple} />
                                      <MobileCount label="YouTube" value={track.youtube} />
                                      <MobileCount label="Total" value={releaseTotal(track)} />
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="ledger-panel-title"
        className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/35"
        onClose={() => setPanel("none")}
      >
        {panel !== "none" ? (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 id="ledger-panel-title" className="font-heading text-lg font-semibold tracking-[-0.02em]">
                  {panel === "import" ? "Import a file" : "Look up an account"}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {panel === "import"
                    ? "Paste Insights JSON or a Wallet CSV. It stays in this browser."
                    : "Sign in with your UnitedMasters email and password."}
                </p>
              </div>
              <Button type="button" variant="ghost" className="h-8 px-2" onClick={() => setPanel("none")}>
                Close
              </Button>
            </div>
            <div className="px-5 py-4">
              {panel === "import" ? (
                <div className="flex flex-col gap-3">
                  <Textarea
                    value={importText}
                    onChange={(event) => setImportText(event.target.value)}
                    placeholder='{"releases":[{"title":"…","spotify_streams":1200}]}'
                    className="min-h-28 rounded-xl font-mono text-xs"
                    aria-label="Insights JSON or Wallet CSV"
                  />
                  <Input
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    aria-label="Upload a CSV or JSON file"
                    onChange={(event) => onFile(event.target.files?.[0])}
                    className="h-10 rounded-xl"
                  />
                  <Button type="button" className="h-9 rounded-xl font-semibold" onClick={onImport}>
                    Import rows
                  </Button>
                  {importError ? (
                    <p className="text-sm text-destructive" role="alert">
                      {importError}
                    </p>
                  ) : null}
                </div>
              ) : (
                <SignInForm
                  key={formKey}
                  onCatalog={(next) => {
                    setCatalog(next);
                    setOpenIds(multiTrackIds(next.releases));
                    setQuery("");
                    setPanel("none");
                  }}
                />
              )}
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}

function MetricCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-4">
      <p className="flex items-center gap-2 text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
        {accent ? <span className={`size-1.5 rounded-full ${accent}`} aria-hidden /> : null}
        {label}
      </p>
      <p className="mt-2 font-mono text-[28px] leading-none tracking-tight text-foreground tabular-nums">
        {value}
      </p>
    </div>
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
      className={`inline-flex items-center gap-1 text-xs font-medium tracking-wide uppercase ${align === "right" ? "ml-auto" : ""}`}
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
  const multi = release.tracks.length > 1;
  return (
    <>
      <TableRow>
        <TableCell>
          <div className="flex flex-col gap-0.5">
            <span className="font-medium text-foreground">{release.title}</span>
            <span className="text-xs text-muted-foreground">
              {release.type ?? "Release"}
              {multi ? ` · ${release.tracks.length} songs · project total` : ""}
            </span>
            {multi ? (
              <button
                type="button"
                className="self-start text-xs font-medium text-foreground underline-offset-4 hover:underline"
                onClick={onToggle}
                aria-expanded={open}
              >
                {open ? "Hide songs" : "Show songs"}
              </button>
            ) : null}
          </div>
        </TableCell>
        <TableCell className="text-muted-foreground">{formatDate(release.releaseDate)}</TableCell>
        <CountCell value={release.spotify} />
        <CountCell value={release.apple} />
        <CountCell value={release.youtube} />
        <TableCell className="text-right font-mono font-medium tabular-nums">
          {numberFormat.format(releaseTotal(release))}
        </TableCell>
      </TableRow>
      {open && multi
        ? release.tracks.map((track) => (
            <TableRow key={`${release.id}-${track.isrc ?? track.title}`} className="bg-muted/60">
              <TableCell className="pl-8 text-muted-foreground">
                {track.title}
                {track.isrc ? <span className="mt-0.5 block font-mono text-[11px]">{track.isrc}</span> : null}
              </TableCell>
              <TableCell />
              <CountCell value={track.spotify} />
              <CountCell value={track.apple} />
              <CountCell value={track.youtube} />
              <TableCell className="text-right font-mono text-muted-foreground tabular-nums">
                {numberFormat.format(releaseTotal(track))}
              </TableCell>
            </TableRow>
          ))
        : null}
    </>
  );
}

function multiTrackIds(releases: ReleaseCount[]): Set<string> {
  return new Set(releases.filter((release) => release.tracks.length > 1).map((release) => release.id));
}

function CountCell({ value }: { value: number | null }) {
  return (
    <TableCell className="text-right font-mono tabular-nums">
      {value == null ? <span className="text-muted-foreground">—</span> : numberFormat.format(value)}
    </TableCell>
  );
}

function MobileCount({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-col">
      <span className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</span>
      <span className="tabular-nums">{value == null ? "—" : numberFormat.format(value)}</span>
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

