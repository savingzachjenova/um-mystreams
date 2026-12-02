import { CatalogBoard } from "@/components/catalog-board";
import { sampleCatalog } from "@/lib/sample";

export default function Home() {
  return (
    <main className="flex min-h-full flex-1">
      <CatalogBoard initial={sampleCatalog()} />
    </main>
  );
}
