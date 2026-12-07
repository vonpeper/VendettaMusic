export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureSqliteSchemaReady } = await import("@/lib/db-bootstrap")
    await ensureSqliteSchemaReady()
  }
}
