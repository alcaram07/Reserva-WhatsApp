# Reserva App

SaaS de reservas para barberías: cada barbería tiene su propia página (`/b/<slug>`), su panel de administración y sus datos aislados. Los clientes reservan online y confirman por WhatsApp.

- **Frontend:** React + Vite + TypeScript (`src/`)
- **Backend:** .NET 9 + EF Core (`server/`)

Arquitectura, variables de entorno, despliegue y alta de barberías: ver [DOCUMENTACION_TECNICA.md](DOCUMENTACION_TECNICA.md).

## Inicio rápido

```bash
cd server && ASPNETCORE_ENVIRONMENT=Development dotnet run --launch-profile http   # API en :5000
npm install && npm run dev                                                         # web en :5173
```

Abrir <http://localhost:5173/b/demo> (barbería demo) o <http://localhost:5173/super> (plataforma).
Las cuentas de prueba están en `server/appsettings.Development.json`.
