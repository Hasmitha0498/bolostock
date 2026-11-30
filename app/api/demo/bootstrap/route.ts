import { getDashboard, listStock } from "@/lib/analytics/views";
import { handle } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { loadEmployees } from "@/lib/ledger/catalog";

/** Resolves (or creates) the visitor's isolated sample salon and returns its starting picture. */
export async function GET() {
  return handle(async () => {
    const session = await getCurrentSession();
    const db = getDb();
    const dashboard = await getDashboard(db, session.id);
    const { items } = await listStock(db, session.id);
    const employees = await loadEmployees(db, session.id);
    return {
      session: { seededAt: session.seededAt.toISOString(), expiresAt: session.expiresAt.toISOString() },
      business: dashboard.business,
      summary: { productsTracked: dashboard.productsTracked, thingsToCheck: dashboard.thingsToCheck },
      products: items,
      employees: employees.map((e) => ({ code: e.code, name: e.name, role: e.role })),
    };
  });
}
