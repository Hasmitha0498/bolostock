// Shared PostgreSQL connection options for the app and the migration runner.
// Managed hosts (Supabase, Neon) need TLS; their certificate chains are not in
// Node's default trust store, so sslmode=require means "encrypt" here, matching libpq.
export function pgConnectionOptions(url) {
  const parsed = new URL(url);
  const mode = parsed.searchParams.get("sslmode");
  const local = ["localhost", "127.0.0.1", "::1", "db"].includes(parsed.hostname);
  parsed.searchParams.delete("sslmode");
  parsed.searchParams.delete("uselibpqcompat");
  const wantsTls = mode ? mode !== "disable" : !local;
  return {
    connectionString: parsed.toString(),
    ssl: wantsTls ? { rejectUnauthorized: false } : undefined,
  };
}
