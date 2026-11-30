export function pgConnectionOptions(url: string): { connectionString: string; ssl: { rejectUnauthorized: boolean } | undefined };
