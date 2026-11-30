import { listStock } from "@/lib/analytics/views";
import { handle } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { loadCatalog } from "@/lib/ledger/catalog";

export async function GET() {
  return handle(async () => {
    const session = await getCurrentSession();
    const db = getDb();
    const { items } = await listStock(db, session.id);
    const catalog = await loadCatalog(db, session.id);
    return {
      products: items.map((i) => {
        const p = catalog.find((x) => x.code === i.code)!;
        return { ...i, aliases: p.aliases, units: p.units, unitCost: p.unitCost, leadDays: p.leadDays, supplierName: p.supplierName };
      }),
    };
  });
}
