import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { loadCatalog, loadEmployees, loadServices } from "@/lib/ledger/catalog";
import { ManualEntry } from "@/components/entry/manual-entry";
import { PageHeader } from "@/components/shared/ui";
import { ENTRY_EXAMPLES } from "@/lib/demo/examples";

export const dynamic = "force-dynamic";
export const metadata = { title: "Type an entry" };

export default async function ManualEntryPage(props: PageProps<"/entry/manual">) {
  const sp = await props.searchParams;
  const servicePrefill = typeof sp.service === "string" ? sp.service : null;
  const example =
    ENTRY_EXAMPLES.find((e) => e.id === sp.example) ??
    (servicePrefill
      ? { id: "used" as const, sentence: "", situation: "", input: { intent: "CONSUME" as const, serviceReference: servicePrefill, lines: [] } }
      : null);
  const session = await getCurrentSession();
  const db = getDb();
  const products = (await loadCatalog(db, session.id)).filter((p) => p.active).map((p) => ({ code: p.code, name: p.name, shortName: p.shortName, baseUnit: p.baseUnit, units: p.units }));
  const employees = (await loadEmployees(db, session.id)).map((e) => ({ code: e.code, name: e.name }));
  const services = (await loadServices(db, session.id)).map((s) => ({ reference: s.reference, employeeName: s.employeeName }));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Type an entry"
        description="Choose what happened and add the products. You'll check everything before it's saved."
      />
      <ManualEntry options={{ products, employees, services }} example={example} />
    </div>
  );
}
