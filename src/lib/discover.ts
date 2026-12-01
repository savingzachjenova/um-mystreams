/** Pages the artist dashboard itself links to. */
export const DASHBOARD_PAGES = [
  "/artist/home",
  "/me/releases",
  "/home",
  "/me/social",
  "/me/money",
] as const;

const PATH_RE = /\/api\/v[12]\/[A-Za-z0-9_./{}%$=-]{1,160}(?:\?[A-Za-z0-9_=&%.-]{1,80})?/g;

const DENY =
  /logout|password|login|verify|invitation|sso|mfa|breach|oauth|email|fin\/|auth\/|logging|apps-flyer|user-name|sync-mfa|is-admin|is-owner|welcome-flow/i;

const ALLOW =
  /stream|insight|analytic|metric|listener|catalog|release|track|milestone|plays|stats|music|artist/i;

export function isSafeScriptPath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (path.includes("..") || path.includes("\\") || /[\s\r\n]/.test(path)) return false;
  return /^\/(?:dist|m\/_next)\/[A-Za-z0-9_./-]+\.js$/.test(path);
}

export function isSafeApiPath(path: string): boolean {
  if (!path.startsWith("/api/v")) return false;
  if (path.includes("..") || path.includes("//") || path.includes("\\") || path.includes("{") || path.includes("$")) {
    return false;
  }
  if (/[\s\r\n]/.test(path)) return false;
  if (DENY.test(path)) return false;
  if (!ALLOW.test(path)) return false;
  return /^\/api\/v[12]\/[A-Za-z0-9_./%-]+(?:\?[A-Za-z0-9_=&%.-]+)?$/.test(path);
}

export function substituteArtist(path: string, artistId: string): string {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(artistId)) return path;
  return path
    .replaceAll("{artist_id}", artistId)
    .replaceAll("{artistId}", artistId)
    .replaceAll("${artistId}", artistId)
    .replaceAll("${id}", artistId);
}

export function extractApiPaths(source: string): string[] {
  const found = new Set<string>();
  for (const match of source.matchAll(PATH_RE)) {
    const path = match[0].replace(/\\u002[fF]/g, "/");
    if (path.includes("..")) continue;
    found.add(path);
  }
  return [...found];
}

export function rankApiPaths(paths: string[]): string[] {
  return [...paths].sort((a, b) => scorePath(b) - scorePath(a));
}

function scorePath(path: string): number {
  if (/stream|insight|plays|listener/i.test(path)) return 5;
  if (/analytic|metric|stats/i.test(path)) return 4;
  if (/release|track|catalog/i.test(path)) return 2;
  if (/\/artists\/me$/.test(path)) return 0;
  return 1;
}

function matchBraces(source: string, open: number): number {
  let depth = 0;
  const limit = Math.min(source.length, open + 12_000);
  for (let i = open; i < limit; i++) {
    const char = source[i];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function extractGraphqlQueries(source: string): string[] {
  const queries: string[] = [];
  const re = /\bquery\s+[A-Za-z0-9_]+\b/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    const brace = source.indexOf("{", match.index);
    if (brace < 0 || brace - match.index > 500) continue;
    const end = matchBraces(source, brace);
    if (end < 0) continue;
    let doc = source.slice(match.index, end + 1).trim();
    if (doc.length > 12_000 || /\bmutation\b/.test(doc)) continue;
    if (!/stream|insight|listener|plays|metric/i.test(doc)) continue;
    doc = attachFragments(doc, source);
    queries.push(doc);
  }
  return [...new Set(queries)].slice(0, 8);
}

function attachFragments(query: string, source: string): string {
  const names = [...query.matchAll(/\.\.\.\s*([A-Za-z0-9_]+)/g)].map((match) => match[1]);
  let extra = "";
  for (const name of names) {
    const idx = source.indexOf(`fragment ${name}`);
    if (idx < 0) continue;
    const brace = source.indexOf("{", idx);
    if (brace < 0) continue;
    const end = matchBraces(source, brace);
    if (end > 0) extra += `\n${source.slice(idx, end + 1)}`;
  }
  return extra ? `${query}\n${extra}` : query;
}

export function extractScriptSrcs(source: string): string[] {
  const found = new Set<string>();
  const patterns = [
    /(?:src|href)\s*=\s*["'](\/[^"']+\.js)["']/g,
    /["'](\/(?:dist|m\/_next)\/[^"']+\.js)["']/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const path = match[1].replace(/\\u002[fF]/g, "/").replace(/\\/g, "");
      if (isSafeScriptPath(path)) found.add(path);
    }
  }
  return [...found];
}

export function extractWebpackChunks(source: string, scriptPath: string): string[] {
  if (!source.includes("chunks/") || !source.includes("/bundle.js")) return [];
  const dir = scriptPath.replace(/[^/]+$/, "");
  const names = new Map<string, string>();
  const hashes = new Map<string, string>();
  for (const match of source.matchAll(/(\d+):"([A-Za-z][A-Za-z0-9_]{2,80})"/g)) {
    names.set(match[1], match[2]);
  }
  for (const match of source.matchAll(/(\d+):"([a-f0-9]{16,40})"/g)) {
    hashes.set(match[1], match[2]);
  }
  const urls: string[] = [];
  for (const [id, hash] of hashes) {
    const name = names.get(id) ?? id;
    const interesting =
      hashes.size <= 12 ||
      /analytic|insight|stream|stats|catalog|release|music|home|dashboard/i.test(name);
    if (!interesting) continue;
    const path = `${dir}chunks/${name}-${hash}/bundle.js`;
    if (isSafeScriptPath(path)) urls.push(path);
  }
  return urls;
}

export function extractJsonBlobs(text: string): unknown[] {
  const blobs: unknown[] = [];
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      blobs.push(JSON.parse(trimmed));
    } catch {
      // Not a single JSON document.
    }
  }
  const scriptRe =
    /<script[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of text.matchAll(scriptRe)) {
    try {
      blobs.push(JSON.parse(match[1]));
    } catch {
      // Ignore malformed embedded JSON.
    }
  }
  const nextData = text.match(
    /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  if (nextData) {
    try {
      blobs.push(JSON.parse(nextData[1]));
    } catch {
      // Ignore.
    }
  }
  return blobs;
}
