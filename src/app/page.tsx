import { CatalogBoard } from "@/components/catalog-board";
import { sampleCatalog } from "@/lib/sample";

export default function Home() {
  return (
    <main className="flex-1 bg-[radial-gradient(ellipse_at_top,oklch(0.32_0.05_78/0.45),transparent_55%)]">
      <CatalogBoard initial={sampleCatalog()} />
    </main>
  );
}
