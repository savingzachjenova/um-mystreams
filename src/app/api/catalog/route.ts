import { parseSession } from "@/lib/session";
import { CatalogError, pullCatalog } from "@/lib/um";

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      { error: "Send the session cookie as JSON." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  const sessionField =
    payload && typeof payload === "object" && "session" in payload
      ? String((payload as { session?: unknown }).session ?? "")
      : "";
  const session = parseSession(sessionField);
  if (!session) {
    return Response.json(
      { error: "Paste the session cookie value from unitedmasters.com." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  try {
    const catalog = await pullCatalog(session);
    return Response.json(catalog, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message =
      error instanceof CatalogError
        ? error.message
        : "UnitedMasters didn't return a catalog.";
    const status = error instanceof CatalogError && /didn't accept/.test(message) ? 401 : 502;
    return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
  }
}
