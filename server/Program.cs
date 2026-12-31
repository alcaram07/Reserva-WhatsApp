using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.IdentityModel.Tokens;
using Npgsql;
using ReservaBackend.Auth;
using ReservaBackend.Data;
using ReservaBackend.Invitaciones;
using ReservaBackend.Notificaciones;
using ReservaBackend.Reservas;
using ReservaBackend.Tenancy;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

// --- Base de datos: PostgreSQL si hay DATABASE_URL (producción), SQLite en local ---
var databaseUrl = config["DATABASE_URL"];
var usarPostgres = !string.IsNullOrEmpty(databaseUrl) &&
                   (databaseUrl.StartsWith("postgres://") || databaseUrl.StartsWith("postgresql://"));
string connectionString;

if (usarPostgres)
{
    var uri = new Uri(databaseUrl!.Replace("postgresql://", "postgres://"));
    var userInfo = uri.UserInfo.Split(':', 2);
    connectionString = new NpgsqlConnectionStringBuilder
    {
        Host = uri.Host,
        Port = uri.Port > 0 ? uri.Port : 5432,
        Database = string.IsNullOrEmpty(uri.AbsolutePath.Trim('/')) ? "neondb" : uri.AbsolutePath.Trim('/'),
        Username = Uri.UnescapeDataString(userInfo[0]),
        Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : "",
        SslMode = SslMode.Require,
        Pooling = true,
        KeepAlive = 30,
    }.ToString();
}
else
{
    connectionString = config.GetConnectionString("DefaultConnection") ?? "Data Source=barberia.db";
}

// Un solo objeto por petición, visible como lectura (ITenantContext) o como escritura (solo para los filtros).
builder.Services.AddScoped<TenantContext>();
builder.Services.AddScoped<ITenantContext>(sp => sp.GetRequiredService<TenantContext>());
builder.Services.AddScoped<ITenantContextSetter>(sp => sp.GetRequiredService<TenantContext>());
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<IDetectorDeConcurrencia, DetectorDeConcurrenciaNpgsql>();
// Avisos automáticos por WhatsApp Cloud API: solo se activan si están WHATSAPP_TOKEN y WHATSAPP_PHONE_NUMBER_ID.
var whatsAppCloud = WhatsAppCloudOptions.Leer(config);
builder.Services.AddSingleton(whatsAppCloud);
builder.Services.AddSingleton(sp => new ColaDeAvisos(whatsAppCloud.Habilitado, sp.GetRequiredService<ILogger<ColaDeAvisos>>()));
builder.Services.AddSingleton<IAvisosDeReserva>(sp => sp.GetRequiredService<ColaDeAvisos>());
if (whatsAppCloud.Habilitado)
{
    builder.Services.AddHttpClient<IWhatsAppNotifier, WhatsAppCloudNotifier>(c => c.Timeout = TimeSpan.FromSeconds(15));
    builder.Services.AddHostedService<AvisosWorker>();
}
builder.Services.AddScoped<IReservaService, ReservaService>();
builder.Services.AddScoped<IInvitacionService, InvitacionService>();
builder.Services.AddDbContext<ReservaDbContext>(options =>
{
    if (usarPostgres)
    {
        options.UseNpgsql(connectionString);
    }
    else
    {
        options.UseSqlite(connectionString);
        // Las migraciones se generan contra PostgreSQL, así que su snapshot nunca coincide al 100% con el modelo
        // de SQLite. La comprobación se mantiene activa en PostgreSQL, que es donde importa.
        options.ConfigureWarnings(w => w.Ignore(RelationalEventId.PendingModelChangesWarning));
    }
});

// --- Autenticación (JWT) ---
var jwtSecret = config["JWT_SECRET"] ?? config["Jwt:Key"];
if (string.IsNullOrEmpty(jwtSecret) || jwtSecret.Length < 32)
    throw new InvalidOperationException("Falta JWT_SECRET (mínimo 32 caracteres). Definila como variable de entorno.");

var claveJwt = TokenService.CrearClave(jwtSecret);
builder.Services.AddSingleton<ITokenService>(sp => new TokenService(claveJwt, sp.GetRequiredService<TimeProvider>()));
builder.Services.AddSingleton<IPasswordHasher<Usuario>, PasswordHasher<Usuario>>();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = claveJwt,
            NameClaimType = "sub",
            RoleClaimType = TokenService.ClaimRole,
            ClockSkew = TimeSpan.FromMinutes(1),
        };
    });
builder.Services.AddAuthorization();

builder.Services.AddScoped<TenantPorSlugFilter>();
builder.Services.AddScoped<TenantPorClaimFilter>();

// --- CORS: solo los orígenes del frontend ---
var origenes = (config["CORS_ORIGINS"] ?? "")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
    .Select(o => o.TrimEnd('/'))
    .ToList();
if (builder.Environment.IsDevelopment())
    origenes.AddRange(new[] { "http://localhost:5173", "http://127.0.0.1:5173" });

builder.Services.AddCors(o => o.AddPolicy("Frontend", p =>
    p.WithOrigins(origenes.Distinct().ToArray()).AllowAnyHeader().AllowAnyMethod()));

// --- Límite de peticiones (por IP) en login y en reservas públicas ---
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    // Render/Vercel están delante del servicio: se confía en su cabecera X-Forwarded-For.
    o.KnownNetworks.Clear();
    o.KnownProxies.Clear();
});
var limiteLogin = config.GetValue("RateLimit:Login", 10);
var limiteReservas = config.GetValue("RateLimit:Reservas", 20);
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy("login", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "desconocida",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = limiteLogin, Window = TimeSpan.FromMinutes(1) }));
    o.AddPolicy("reservas", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "desconocida",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = limiteReservas, Window = TimeSpan.FromMinutes(1) }));
});

builder.Services.AddControllers().ConfigureApiBehaviorOptions(o =>
{
    // Errores de validación con el mismo formato que el resto de la API: { "error": "..." }
    o.InvalidModelStateResponseFactory = ctx =>
    {
        var campos = ctx.ModelState.Where(e => e.Value?.Errors.Count > 0).Select(e => e.Key).Where(k => k != "").ToList();
        var propios = ctx.ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage)
            .FirstOrDefault(m => !string.IsNullOrEmpty(m) && !m.StartsWith("The ") && !m.StartsWith("A non-empty"));
        var mensaje = propios ?? (campos.Count > 0 ? $"Datos inválidos: {string.Join(", ", campos)}." : "Datos inválidos.");
        return new BadRequestObjectResult(new { error = mensaje });
    };
});

var app = builder.Build();

app.UseForwardedHeaders();
app.UseExceptionHandler(handler => handler.Run(async ctx =>
{
    ctx.Response.StatusCode = StatusCodes.Status500InternalServerError;
    await ctx.Response.WriteAsJsonAsync(new { error = "Error interno del servidor." });
}));

if (!usarPostgres && !app.Environment.IsDevelopment())
    app.Logger.LogWarning("Usando SQLite fuera de desarrollo.");
if (origenes.Count == 0)
    app.Logger.LogWarning("CORS_ORIGINS no está definida: el navegador bloqueará las llamadas desde el frontend.");

// --- Migraciones y datos iniciales (si fallan, el servicio no arranca: mejor que quedar a medias) ---
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ReservaDbContext>();
    app.Logger.LogInformation("Aplicando migraciones ({Proveedor})...", usarPostgres ? "PostgreSQL" : "SQLite");
    await db.Database.MigrateAsync();
    await DbSeeder.SeedAsync(scope.ServiceProvider, config, app.Logger);
}

app.UseRateLimiter();
app.UseCors("Frontend");
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", () => Results.Ok("Server is alive"));
app.MapControllers();

app.Run();
