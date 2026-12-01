import { readLiveCatalog } from "@/lib/insights";
import { parseSession } from "@/lib/session";
import { CatalogError, pullCatalog } from "@/lib/um";
import { LoginError, withSignedInPage } from "@/lib/um-login";

const headers = { "cache-control": "no-store" };

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      { error: "Enter the email and password for your UnitedMasters account." },
      { status: 400, headers },
    );
  }

  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const email = typeof body.email === "string" ? body.email : "";
  const password = typeof body.password === "string" ? body.password : "";

  try {
    if (email || password) {
      const catalog = await withSignedInPage(email, password, (browserPage) => readLiveCatalog(browserPage));
      return Response.json(catalog, { headers });
    }
    const session = parseSession(typeof body.session === "string" ? body.session : "");
    if (!session) {
      return Response.json(
        { error: "Enter the email and password for your UnitedMasters account." },
        { status: 400, headers },
      );
    }
    const catalog = await pullCatalog(session);
    return Response.json(catalog, { headers });
  } catch (error) {
    if (error instanceof LoginError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    const message =
      error instanceof CatalogError
        ? error.message
        : "UnitedMasters didn't return a catalog.";
    const status = error instanceof CatalogError && /didn't accept/.test(message) ? 401 : 502;
    return Response.json({ error: message }, { status, headers });
  }
}
