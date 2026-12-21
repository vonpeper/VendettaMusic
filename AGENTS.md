<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:operations-directive -->
# Directivas de Operación y Arquitectura (Vendetta Music)

Este proyecto corre en producción utilizando contenedores gestionados por systemd/Quadlet y Traefik v3 como reverse proxy con certificados SSL automáticos.

## 1. Reglas de Oro de Arquitectura
1. **Contenedores y Servicios:** La arquitectura corre con Podman Quadlet / systemd units.
2. **Red & Reverse Proxy:** Se conecta a la red compartida con etiquetas de Traefik para enrutamiento y certificados SSL automáticos.
3. **Flujo de Despliegue / Actualización:**
   - La configuración de variables de entorno reside en archivos `.env` protegidos fuera del repositorio de código.
   - Las units de servicio se gestionan mediante systemd.
   - **Flujo oficial de despliegue (`propodvps3`):** Push a `main` dispara `.github/workflows/build.yml` (`deploy-vps3`), que publica `ghcr.io/vonpeper/vendettamusic:sha-<7>` y ejecuta el comando forzado SSH con llave Ed25519 dedicada (`StrictHostKeyChecking=yes`). Los workflows legacy de Dokploy fueron retirados.
   - **Cero despliegues manuales ni `ssh -t` al usuario:** Prohibido pedir al usuario correr comandos `ssh -t`, `sudo`, ni scripts en `propodvps1` o `propodvps3`. Toda migración de columnas SQLite o sincronización única de datos debe ir en `prisma/migrations` y de forma idempotente en `src/lib/db-bootstrap.ts` (`ensureSqliteSchemaReady()` con respaldo previo `VACUUM INTO` y registro en `_VendettaSeedHistory`), para que un simple `git push origin main` aplique código y base de datos de punta a punta de forma 100% automática.
   - **Acceso SSH & CrowdSec:** Usar llaves Ed25519 en puerto `2226` (`IdentitiesOnly yes`), nunca incluir contraseñas en comandos (`sudo -S` prohibido). Para revisar o liberar clientes bloqueados usar `ssh csops-vps1 buscar <IP>`, `ssh csops-vps1 alertas <horas>` y `ssh csops-vps1 desbanear <IP> <motivo>`.

## 2. Reglas para Agentes al Modificar Código
1. **Lee antes de escribir.** Revisa el contexto antes de editar y sigue las convenciones existentes.
2. **Cambios mínimos y enfocados.** Toca solo lo necesario para la tarea.
3. **Secrets y entorno.** Nunca hardcodees claves, contraseñas, teléfonos ni credenciales en el código; usa variables de entorno debidamente tipadas y aisladas.
4. **Higiene CrowdSec (Anti-Bloqueos):**
   - Nunca reintentar peticiones HTTP 401, 403 o 404 en bucle (solo reintentos con backoff en 5xx/red, máx 3).
   - Usar `prefetch={false}` en `<Link>` hacia rutas de `/admin` o `/auth/*` para evitar ráfagas `?_rsc=`.
   - Mantener activos (`200`) `/favicon.ico`, `/robots.txt`, `/apple-touch-icon.png` y `/site.webmanifest` / `/manifest.webmanifest`.
   - No invocar endpoints `/api/admin/*` sin token/sesión desde páginas públicas.
5. **Verificación obligatoria.** Asegura que `npm run ts-check` y `npm run build` compilen sin errores antes de entregar.
<!-- END:operations-directive -->
