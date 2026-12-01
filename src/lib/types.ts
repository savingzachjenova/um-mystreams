export type Platform = "spotify" | "apple" | "youtube";

export type TrackCount = {
  title: string;
  isrc: string | null;
  spotify: number | null;
  apple: number | null;
  youtube: number | null;
};

export type ReleaseCount = {
  id: string;
  title: string;
  type: string | null;
  releaseDate: string | null;
  upc: string | null;
  spotify: number | null;
  apple: number | null;
  youtube: number | null;
  tracks: TrackCount[];
};

export type CatalogSource = "unitedmasters" | "import" | "sample";

export type Catalog = {
  source: CatalogSource;
  artistName: string | null;
  releases: ReleaseCount[];
  fetchedAt: string;
  note: string;
  warnings: string[];
  tried: string[];
};

export type PlatformTotals = Record<Platform, number | null> & { total: number };
