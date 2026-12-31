# Documentación Técnica - Reserva App (SaaS multi-barbería)

Aplicación de reservas para barberías. **Una sola instalación** (un frontend, un backend, una base de datos) sirve a muchas barberías; cada una es un *tenant* con sus datos aislados.

## 🏗️ Arquitectura
- **Frontend:** React 19 + Vite + TypeScript + React Router (`src/`). Desplegado en Vercel.
- **Backend:** .NET 9 Web API + EF Core (`server/`). Desplegado en Render (Docker, Alpine).
- **Base de datos:** PostgreSQL en Neon (producción) · SQLite (`server/barberia.db`) en local.
- **Autenticación:** JWT (12 h) firmado con `JWT_SECRET`. Contraseñas con hash (ASP.NET `PasswordHasher`).

### Multi-tenancy
- Cada barbería es una fila de `Barberias` con un **slug** único (ej. `barberia-juan`). Sus datos viven en `Servicios`, `Barberos`, `Horarios` y `Reservas`, todos con `BarberiaId`.
- `ReservaDbContext` aplica un **filtro global** por `BarberiaId` a toda entidad que implemente `ITenantEntity` (se descubre por tipo: una entidad nueva queda aislada sin configurarla a mano) y asigna el tenant automáticamente al insertar. Si no hay tenant resuelto el filtro no devuelve nada (falla "cerrado").
- El tenant se lee con `ITenantContext` (solo lectura) y solo lo fijan los dos filtros, a través de `ITenantContextSetter`; una vez resuelto no se puede cambiar dentro de la petición.
- El tenant **nunca viene del cuerpo de la petición**:
  - rutas públicas `api/b/{slug}/...` → se resuelve por el slug de la URL (`TenantPorSlugFilter`);
  - rutas `api/admin/...` → se resuelve por el claim `barberia_id` del JWT (`TenantPorClaimFilter`, que además exige que la barbería siga activa).

### URLs del frontend
| Ruta | Quién | Qué |
|---|---|---|
| `/` | público | portada con dos caminos: «¿Tenés una barbería?» → **Entrar a mi panel** (`/acceso`, arriba) y «¿Querés reservar un turno?» (código de la barbería) |
| `/acceso` | dueño de barbería y superadmin | **único login de la app** para todos los roles (`/super` y `/admin` mandan aquí si no hay sesión y, tras entrar, vuelven a donde se quería ir) (email + contraseña con botón para ver la contraseña, sin slug) y ayuda «¿No podés entrar?»; redirige a `/super` o a `/admin` según la cuenta |
| `/invitacion/:token` | dueño de barbería (público, con el enlace) | pantalla donde el dueño **elige su contraseña** con el enlace que le mandó el superadmin; al guardar queda con la sesión iniciada y pasa a `/admin`. Si el enlace venció o ya se usó lo explica |
| `/b/:slug` | cliente final | asistente de reserva. **Una URL única por barbería** (es la que se comparte con los clientes) |
| `/admin` | admin de cualquier barbería (sin sesión → `/acceso`) | **Misma URL para todas**: reservas, servicios, barberos, configuración y horarios de *la barbería de quien inició sesión* (la barbería sale del token, no de la dirección). `/b/:slug/admin` redirige aquí |
| `/super` | superadmin de la plataforma (sin sesión → `/acceso`; un dueño → `/admin`) | tarjetas por barbería con su estado de configuración («Lista para recibir reservas» / «Falta configurar: …»), alta en 3 pasos y botón **Gestionar** (entra como admin) |
| `/super/barberias/:id` | superadmin de la plataforma | **ficha** de la barbería: estado, enlaces (con botón copiar), dueño (editar slug y email, cambiar contraseña) y activar/desactivar con confirmación |

### API
| Ruta | Acceso |
|---|---|
| `POST /api/auth/login` `{email, password, slug?}` | público (límite 10/min por IP) |
| `GET /api/auth/invitacion/{token}` · `POST /api/auth/invitacion/{token}/aceptar` `{password}` | público (mismo límite que el login). `GET` devuelve el email y el nombre de la barbería; `POST` fija la contraseña, consume el enlace y devuelve lo mismo que el login |
| `GET /api/b/{slug}` (incluye `avisoAutomatico`) · `GET /api/b/{slug}/ocupacion?fecha=` · `POST /api/b/{slug}/reservas` | público (reservas: 20/min por IP) |
| `/api/admin/{reservas,servicios,barberos,horarios,config}` (servicios y barberos admiten `PUT /{id}`) | rol `admin` |
| `/api/super/barberias` (GET devuelve además `barberos`, `servicios`, `horarios` y `whatsappConfigurado` de cada barbería, para mostrar qué le falta; POST con `barbero` = primer barbero) · `PUT .../{id}` (slug y email del admin) · `PUT .../{id}/activa` · `PUT .../{id}/password` · `POST .../{id}/invitacion` · `POST .../{id}/entrar` | rol `superadmin` |

**Invitaciones.** `POST /api/super/barberias` ya no exige contraseña: si no se manda `adminPassword`, el dueño queda sin contraseña y la respuesta trae `invitacion: { token, expiraEn }`. `POST .../{id}/invitacion` genera otra (sirve para la primera contraseña y para «olvidé mi contraseña») y **anula las anteriores pendientes**. El código tiene 256 bits aleatorios y en la base solo se guarda su hash SHA-256 (tabla `Invitaciones`): se ve una única vez, en la respuesta que lo genera. Es de un solo uso, vence a los 7 días y si dos personas lo aceptan a la vez solo una lo logra. Mientras no se acepte, la contraseña anterior (si había) sigue valiendo; un dueño sin contraseña no puede entrar (`Usuario.PasswordHash` es nulo). `GET /api/super/barberias` suma `duenioTienePassword` e `invitacionPendienteHasta`. La lógica vive en `server/Invitaciones/InvitacionService.cs` (`IInvitacionService`).

`POST /api/super/barberias/{id}/entrar` devuelve un token de **admin de esa barbería** para que el superadmin la configure. Dura 2 h, lleva el claim `impersonado` y queda registrado en el log del backend (quién entró y a qué barbería). Falla con 409 si la barbería está desactivada. El frontend guarda la sesión del superadmin dentro de la sesión (`superToken`) y muestra siempre un banner con **Volver a la plataforma**.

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
1. Entrar a `/acceso` con el superadmin (te lleva a `/super`) → **Nueva barbería** (nombre, slug, **primer barbero** y email del dueño). La contraseña ya no se define: se genera una **invitación** (opcionalmente, «Prefiero definir yo la contraseña»). Una barbería sin barberos no puede recibir reservas, por eso el primero es obligatorio en el formulario.
2. Al crearla aparece la tarjeta **«Barbería creada»** con el enlace para clientes (`/b/<slug>`), el del panel (`/admin`, igual para todas) y el email del dueño. Con el botón **Gestionar** (en la tarjeta o en la ficha de la barbería) el superadmin entra como admin al panel (`/admin`) de esa barbería; el cuadro **Primeros pasos** le indica qué falta (barberos, servicios, horarios, WhatsApp). Se completa en las pestañas Servicios, Barberos y Configuración (servicios y barberos se pueden crear, **editar** y borrar).
3. Mandar al dueño el **mensaje de bienvenida** (botón *Copiar mensaje* o *Enviar por WhatsApp*, en la tarjeta «Barbería creada»). Trae su **enlace de invitación** (`/invitacion/<código>`, de un solo uso, vence a los 7 días y **se muestra una sola vez**), el email, los primeros pasos y el enlace para clientes, y nunca una contraseña. El dueño abre el enlace, elige su contraseña y queda dentro de su panel; después entra desde la portada → «Entrar a mi panel» (`/acceso`) y completa **WhatsApp** (con código de país, solo dígitos) y lo que falte.
4. Sin correo transaccional todavía: si el dueño pierde el enlace o olvida la contraseña, el superadmin entra a su **ficha** → «Dueño y acceso / Avisar al dueño» y genera un enlace nuevo (el anterior deja de servir). También puede definir la contraseña a mano («Definir contraseña a mano»). La ficha muestra si el dueño ya eligió su contraseña, si hay una invitación pendiente o si venció. Desactivar una barbería bloquea su página pública y su login (los tokens vigentes dejan de funcionar al instante).

## 📲 Avisos automáticos por WhatsApp (Cloud API de Meta)
Al guardarse una reserva, el backend puede avisar solo al WhatsApp de la barbería, sin que el cliente toque «Enviar». Está **apagado por defecto**: se activa únicamente si existen las dos variables obligatorias. Sin ellas todo sigue como antes (el cliente abre WhatsApp con el mensaje armado).

| Variable (Render → Environment) | Obligatoria | Qué es |
|---|---|---|
| `WHATSAPP_TOKEN` | sí | token permanente de un *usuario del sistema* de Meta Business (secreto: solo en Render) |
| `WHATSAPP_PHONE_NUMBER_ID` | sí | ID del número emisor (panel de WhatsApp en developers.facebook.com, no es el teléfono) |
| `WHATSAPP_TEMPLATE` | no (`nueva_reserva`) | nombre de la plantilla aprobada |
| `WHATSAPP_TEMPLATE_LANG` | no (`es`) | código de idioma de la plantilla; **debe coincidir exactamente con el idioma elegido en Meta**: si la plantilla es «Español (Uruguay)» hay que poner `es_UY` |
| `WHATSAPP_API_VERSION` | no (`v21.0`) | versión de la Graph API |
| `WHATSAPP_API_URL` | no | solo para pruebas con un Meta falso |

**Plantilla** (categoría *Utilidad*/*Utility*, nombre `nueva_reserva`), con 7 variables en este orden: `{{1}}` barbería, `{{2}}` cliente, `{{3}}` teléfono del cliente, `{{4}}` servicio, `{{5}}` barbero, `{{6}}` fecha (dd/mm/aaaa), `{{7}}` hora. Meta rechaza cuerpos que empiezan o terminan con una variable o que tienen demasiadas variables para su longitud, así que el texto que se usó (y se aceptó para revisión) es:

```
Hola, tenés una nueva reserva en {{1}}.

Cliente: {{2}}
Teléfono: {{3}}
Servicio: {{4}}
Barbero: {{5}}
Fecha: {{6}}
Hora: {{7}} hs

Revisá todos los detalles en tu panel de administración.
```

Muestras que pide Meta para las variables: Barbería Demo, Juan Pérez, 099123456, Corte, Mateo, 15/01/2027, 15:30. Encabezado, pie y botones, vacíos. Si el editor de Meta deforma las llaves al pegar (`{{{3}}`), vaciar el cuadro, recargar la página y usar el botón *Agregar variable* en lugar de escribir las llaves a mano. El texto es libre mientras conserve las 7 variables en ese orden; si se cambia el orden o la cantidad hay que cambiar también `WhatsAppCloudNotifier.Variables`.

**Cómo funciona** (`server/Notificaciones/`): `ReservaService` encola un `AvisoReserva` cuando la reserva ya está guardada; `AvisosWorker` (servicio en segundo plano) lo envía con `WhatsAppCloudNotifier`. Una caída de Meta nunca demora ni hace fallar una reserva. Ante un error pasajero (red, 429, 5xx) reintenta 2 veces (a los 2 s y a los 10 s); ante uno definitivo (401 token inválido, plantilla inexistente, número inválido) no reintenta. Los fallos quedan en el log con el código de error de Meta (nunca el token ni teléfonos). La cola vive en memoria: si Render reinicia el servicio en ese instante, el aviso pendiente se pierde (la reserva sí queda guardada y visible en `/admin`).

`GET /api/b/{slug}` informa `avisoAutomatico`: si es `true`, la pantalla de reserva no abre WhatsApp y muestra «Ya avisamos a la barbería» (con un enlace opcional para escribirles igual).

**Puesta en marcha:** crear la app en Meta (producto WhatsApp), registrar el número emisor, enviar la plantilla a aprobación, generar el token permanente y cargar las dos variables en Render. Mientras el número esté en modo de prueba, Meta solo entrega a los números destinatarios que se agreguen a mano en el panel. Cada barbería debería aceptar recibir estos avisos y Meta cobra por mensaje de plantilla (ver la tarifa del país).

**Prueba local:** `server/scripts/test_whatsapp.py` levanta un Meta falso en el puerto 9100 y comprueba el contenido del mensaje, los reintentos y que la reserva no falle (instrucciones de arranque en la cabecera del script).

## 🚀 Despliegue

### Objetivo: una sola instancia
Se conserva la **instancia A**: proyecto Vercel `reserva-whats-app` (`https://reserva-whats-app.vercel.app`) y su backend en Render (`https://reserva-whatsapp.onrender.com`). Se elimina la instancia B (`reserva-whats-app-lhnv` y `reserva-whatsapp-jv`).

**Checklist (en este orden).** Los secretos se generan aparte y se pegan en el panel de Render a mano; no van al repo.

1. **Render, servicio de la instancia A → Environment.** Agregar:
   - `JWT_SECRET` (≥ 32 caracteres aleatorios), `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` (≥ 8).
   - `CORS_ORIGINS` = `https://reserva-whats-app.vercel.app`
   - Confirmar que siguen `ASPNETCORE_ENVIRONMENT=Production`, `PORT=8080` y `DATABASE_URL`.
2. **Vercel, `reserva-whats-app` → Environment Variables:** `VITE_API_URL` debe ser `https://reserva-whatsapp.onrender.com` (sin barra final). Ya lo es, pero Vercel oculta el valor: verificarlo o volver a guardarlo.
3. **Neon:** la base de datos que usa el servicio A debe quedar **vacía** (el esquema nuevo no es compatible con el anterior y los datos eran de prueba). En el SQL Editor de Neon: `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`. *Hacerlo justo antes del paso 4: desde ese momento el backend viejo deja de funcionar.*
4. **Mergear el PR a `main`.** Render y Vercel despliegan solos. En el primer arranque el backend crea el esquema y el superadmin. Si falta `JWT_SECRET` el servicio no levanta y el log de Render lo dice.
5. **Comprobar:** `SUPERADMIN_EMAIL=... SUPERADMIN_PASSWORD=... python server/scripts/smoke_deploy.py https://reserva-whatsapp.onrender.com https://reserva-whats-app.vercel.app` (solo lectura; puede tardar ~1 min si Render está dormido).
6. **Primer uso:** entrar a `/super`, crear la primera barbería y probar su `/b/<slug>`.
7. **Limpieza (cuando todo funcione):** borrar el proyecto Vercel `reserva-whats-app-lhnv`, el servicio Render `reserva-whatsapp-jv` y su base de Neon (si es una distinta). Quitar `SUPERADMIN_PASSWORD` de Render si se prefiere (solo se usa mientras no exista un superadmin).

**Si algo sale mal:** el despliegue anterior sigue disponible en el historial de Render/Vercel (*Rollback*), pero la base ya habrá sido vaciada: como eran datos de prueba, se vuelve a empezar desde el paso 6.

Con el plan gratuito de Render el servicio se duerme: la primera petición tarda ~15-20 s (la página pública avisa al usuario).

### Estado verificado el 2026-12-23 (ANTES de unificar)
Había **dos instalaciones independientes** que simulaban dos clientes:

| | Instancia A | Instancia B |
|---|---|---|
| Proyecto Vercel | `reserva-whats-app` | `reserva-whats-app-lhnv` |
| URL | `https://reserva-whats-app.vercel.app` | `https://reserva-whats-app-lhnv.vercel.app` |
| Backend Render | `reserva-whatsapp.onrender.com` | `reserva-whatsapp-jv.onrender.com` |

Ambos proyectos de Vercel (equipo `barberia-app`, plan Hobby) están conectados al mismo repo `alcaram07/Reserva-WhatsApp`, rama `main`, con preset Vite sin overrides, solo dominios `*.vercel.app` y la variable `VITE_API_URL` (su valor está oculto tras un código por correo). Qué base de Neon usaba cada backend no se verificó. La cuenta de Vercel no tiene 2FA activado.

## 🎨 Identidad visual
Carbón, crema y cobre, con títulos serif. Todo sale de variables CSS en `src/index.css` (superficies, texto, cobre, estados, `--font-display`/`--font-body` y la franja «poste de barbero» `--poste`); `src/App.css` solo tiene componentes y usa esas variables. Para cambiar la paleta basta con editar `:root` de `index.css`. Las tipografías (Fraunces e Inter) están autoalojadas con `@fontsource-variable/*` e importadas en `src/main.tsx`, así que no hay pedidos a servidores externos. El verde de WhatsApp (`--wa`) se reserva para los botones que abren WhatsApp. Al cambiar colores de texto hay que mantener un contraste de al menos 4,5:1 sobre su fondo.

## 📁 Archivos clave
- `server/Program.cs`: configuración (DB, JWT, CORS, límites, migraciones al arrancar).
- `server/Data/`: modelo (`Models.cs`), contexto con filtros por tenant, alta de barbería, seeder.
- `server/Tenancy/`: resolución del tenant por slug o por token.
- `server/Reservas/`: `ReservaService` (reglas de reserva: validaciones, cupo y transacción serializable); el controlador solo traduce su resultado a HTTP. El choque de concurrencia lo detecta `IDetectorDeConcurrencia` (implementación de PostgreSQL en `server/Data/`), así la lógica no depende de Npgsql.
- `server/Auth/`: `ITokenService` / `TokenService` (emisión de JWT). El reloj se inyecta con `TimeProvider` para poder fijar la hora en pruebas.
- `server/Controllers/`: `PublicoController`, `AdminControllers`, `SuperController`, `AuthController`.
- `src/api.ts`: cliente HTTP · `src/pages/`: Reservar, AdminPanel, SuperPanel (listado y alta en 3 pasos, `NuevaBarberia`), SuperFicha, Landing.
