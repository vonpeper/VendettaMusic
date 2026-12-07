/**
 * Ejecuta tareas secundarias (p. ej. envíos a Evolution API) sin bloquear la UI.
 * Usa `after()` de Next.js cuando se invoca dentro de un ciclo HTTP/Server Action,
 * y hace fallback a fire-and-forget seguro en scripts/tests fuera de request scope.
 */
export function runAsyncBackground(task: () => Promise<void>, label = "AsyncBackground"): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { after } = require("next/server") as typeof import("next/server")
    after(async () => {
      try {
        await task()
      } catch (err) {
        console.warn(`[${label}] Background task error:`, err)
      }
    })
  } catch {
    void task().catch((err) => {
      console.warn(`[${label}] Detached task error:`, err)
    })
  }
}
