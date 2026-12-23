# Documentación Técnica - Reserva App (SaaS multi-barbería)

Aplicación de reservas para barberías. **Una sola instalación** (un frontend, un backend, una base de datos) sirve a muchas barberías; cada una es un *tenant* con sus datos aislados.

## 🏗️ Arquitectura
- **Frontend:** React 19 + Vite + TypeScript + React Router (`src/`). Desplegado en Vercel.
- **Backend:** .NET 9 Web API + EF Core (`server/`). Desplegado en Render (Docker, Alpine).
- **Base de datos:** PostgreSQL en Neon (producción) · SQLite (`server/barberia.db`) en local.
- **Autenticación:** JWT (12 h) firmado con `JWT_SECRET`. Contraseñas con hash (ASP.NET `PasswordHasher`).

### Multi-tenancy
- Cada barbería es una fila de `Barberias` con un **slug** único (ej. `barberia-juan`). Sus datos viven en `Servicios`, `Barberos`, `Horarios` y `Reservas`, todos con `BarberiaId`.
- `ReservaDbContext` aplica un **filtro global** por `BarberiaId` a esas cuatro tablas y asigna el tenant automáticamente al insertar. Si no hay tenant resuelto el filtro no devuelve nada (falla "cerrado").
- El tenant **nunca viene del cuerpo de la petición**:
  - rutas públicas `api/b/{slug}/...` → se resuelve por el slug de la URL (`TenantPorSlugFilter`);
  - rutas `api/admin/...` → se resuelve por el claim `barberia_id` del JWT (`TenantPorClaimFilter`, que además exige que la barbería siga activa).

### URLs del frontend
| Ruta | Quién | Qué |
|---|---|---|
| `/` | público | portada (ir a una barbería por su código) |
| `/b/:slug` | cliente final | asistente de reserva |
| `/b/:slug/admin` | admin de esa barbería | reservas, servicios, barberos, configuración y horarios |
| `/super` | superadmin de la plataforma | alta, activación y contraseñas de las barberías |

### API
| Ruta | Acceso |
|---|---|
| `POST /api/auth/login` `{email, password, slug?}` | público (límite 10/min por IP) |
| `GET /api/b/{slug}` · `GET /api/b/{slug}/ocupacion?fecha=` · `POST /api/b/{slug}/reservas` | público (reservas: 20/min por IP) |
| `/api/admin/{reservas,servicios,barberos,horarios,config}` | rol `admin` |
| `/api/super/barberias` (GET, POST) · `PUT .../{id}/activa` · `PUT .../{id}/password` | rol `superadmin` |

Errores: siempre `{ "error": "mensaje" }`. Las reservas se validan (formato, fecha no pasada, servicio/barbero/horario existentes en esa barbería) y la comprobación de cupo + insert corre en una transacción *serializable*.

## ⚙️ Variables de entorno

**Backend (Render)**
| Variable | Obligatoria | Descripción |
|---|---|---|
| `DATABASE_URL` | sí (prod) | Cadena `postgres://...` de Neon. Sin ella usa SQLite local. |
| `JWT_SECRET` | **sí** | Mínimo 32 caracteres aleatorios. Sin ella el servicio no arranca. |
| `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` | sí (primer arranque) | Crea el superadmin si no existe ninguno (contraseña ≥ 8). Después se pueden quitar. |
| `CORS_ORIGINS` | **sí** | Orígenes permitidos separados por coma, ej. `https://reserva-whats-app.vercel.app`. Sin ella el navegador bloquea al frontend. |
| `ASPNETCORE_ENVIRONMENT` | sí | `Production` |
| `RateLimit__Login`, `RateLimit__Reservas` | no | Peticiones/minuto/IP (por defecto 10 y 20). |

**Frontend (Vercel)**
| Variable | Descripción |
|---|---|
| `VITE_API_URL` | URL del backend (ej. `https://reserva-whatsapp.onrender.com`). **Obligatoria en producción**: ya no hay una URL de respaldo en el código. Se incrusta al compilar → cambiarla exige un redeploy. |

`vercel.json` reescribe todas las rutas a `index.html` (necesario para entrar directo a `/b/mi-barberia`).

## 💻 Desarrollo local
```bash
# Backend (http://localhost:5000, SQLite, migraciones y datos demo automáticos)
cd server && ASPNETCORE_ENVIRONMENT=Development dotnet run --launch-profile http
# Frontend (http://localhost:5173)
npm install && npm run dev
```
En Development, `server/appsettings.Development.json` trae credenciales **solo de prueba** (superadmin y la barbería `demo`, en `/b/demo`). Para empezar de cero, borrar `server/barberia.db`.

**Pruebas:** `server/scripts/test_api.py` (ver su cabecera). Cubre permisos, aislamiento entre barberías, validaciones, reservas simultáneas y límites de peticiones. Frontend: `npm run lint` y `npm run build`.

## 🗄️ Migraciones
- Se generan **siempre contra PostgreSQL** (`DesignTimeFactory`): `cd server && dotnet ef migrations add NombreDelCambio`.
- El backend las aplica al arrancar; si fallan, el servicio **no arranca** (ya no hay "auto-reparación" silenciosa).
- SQLite (local) ejecuta las mismas migraciones; ahí se silencia `PendingModelChangesWarning` porque el snapshot es de PostgreSQL. En PostgreSQL esa comprobación sigue activa.
- Hay una única migración `InicialMultiTenant` (se reinició el historial cuando se pasó a multi-tenant).

## 🏪 Dar de alta una barbería
1. Entrar a `/super` con el superadmin → **Nueva barbería** (nombre, slug, email y contraseña inicial del admin).
2. Pasarle al dueño su enlace `/b/<slug>` y sus credenciales. Entra en `/b/<slug>/admin`, completa **WhatsApp** (con código de país, solo dígitos), servicios, barberos y horarios.
3. Sin correo transaccional todavía: si olvida la contraseña, el superadmin la restablece desde `/super`. Desactivar una barbería bloquea su página pública y su login (los tokens vigentes dejan de funcionar al instante).

## 🚀 Despliegue

### Objetivo: una sola instancia
1. **Neon:** usar una base **vacía** (el esquema nuevo no es compatible con el anterior; los datos previos eran de prueba). Para reutilizar una existente: `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`.
2. **Render:** un único Web Service (Docker, `server/Dockerfile`) con las variables de la tabla de arriba.
3. **Vercel:** un único proyecto con `VITE_API_URL` apuntando a ese backend. Borrar el segundo proyecto y el segundo servicio de Render.
4. `git push origin main` despliega ambos. Primer arranque: crea el esquema y el superadmin.
5. Con el plan gratuito de Render el servicio se duerme: la primera petición tarda ~15-20 s (la página pública avisa al usuario).

### Estado verificado el 2026-12-23 (ANTES de unificar)
Había **dos instalaciones independientes** que simulaban dos clientes:

| | Instancia A | Instancia B |
|---|---|---|
| Proyecto Vercel | `reserva-whats-app` | `reserva-whats-app-lhnv` |
| URL | `https://reserva-whats-app.vercel.app` | `https://reserva-whats-app-lhnv.vercel.app` |
| Backend Render | `reserva-whatsapp.onrender.com` | `reserva-whatsapp-jv.onrender.com` |

Ambos proyectos de Vercel (equipo `barberia-app`, plan Hobby) están conectados al mismo repo `alcaram07/Reserva-WhatsApp`, rama `main`, con preset Vite sin overrides, solo dominios `*.vercel.app` y la variable `VITE_API_URL` (su valor está oculto tras un código por correo). Qué base de Neon usaba cada backend no se verificó. La cuenta de Vercel no tiene 2FA activado.

## 📁 Archivos clave
- `server/Program.cs`: configuración (DB, JWT, CORS, límites, migraciones al arrancar).
- `server/Data/`: modelo (`Models.cs`), contexto con filtros por tenant, alta de barbería, seeder.
- `server/Tenancy/`: resolución del tenant por slug o por token.
- `server/Controllers/`: `PublicoController`, `AdminControllers`, `SuperController`, `AuthController`.
- `src/api.ts`: cliente HTTP · `src/pages/`: Reservar, AdminPanel, SuperPanel, Landing.
