using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace ReservaBackend.Data;

public static class DbSeeder
{
    /// <summary>
    /// Crea el superadmin de la plataforma si todavía no hay ninguno (credenciales por variables de entorno
    /// <c>SUPERADMIN_EMAIL</c> / <c>SUPERADMIN_PASSWORD</c>) y, solo si se pide, una barbería demo para desarrollo.
    /// </summary>
    public static async Task SeedAsync(IServiceProvider services, IConfiguration config, ILogger logger)
    {
        var db = services.GetRequiredService<ReservaDbContext>();
        var hasher = services.GetRequiredService<IPasswordHasher<Usuario>>();
        var time = services.GetRequiredService<TimeProvider>();

        if (!await db.Usuarios.AnyAsync(u => u.Rol == Roles.SuperAdmin))
        {
            var email = (config["SUPERADMIN_EMAIL"] ?? config["SuperAdmin:Email"])?.Trim().ToLowerInvariant();
            var password = config["SUPERADMIN_PASSWORD"] ?? config["SuperAdmin:Password"];

            if (string.IsNullOrEmpty(email) || string.IsNullOrEmpty(password))
            {
                logger.LogWarning("No hay superadmin y faltan SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD: no se podrán dar de alta barberías.");
            }
            else if (password.Length < 8)
            {
                throw new InvalidOperationException("SUPERADMIN_PASSWORD debe tener al menos 8 caracteres.");
            }
            else
            {
                var superadmin = new Usuario { Email = email, Rol = Roles.SuperAdmin };
                superadmin.PasswordHash = hasher.HashPassword(superadmin, password);
                db.Usuarios.Add(superadmin);
                await db.SaveChangesAsync();
                logger.LogInformation("Superadmin creado: {Email}", email);
            }
        }

        if (config.GetValue<bool>("Seed:Demo") && !await db.Barberias.AnyAsync(b => b.Slug == "demo"))
        {
            var email = config["Seed:DemoEmail"] ?? "demo@local.test";
            var password = config["Seed:DemoPassword"] ?? throw new InvalidOperationException("Falta Seed:DemoPassword.");
            var barberia = await BarberiaAlta.CrearAsync(db, hasher, time, "Barbería Demo", "demo", email, password);

            db.Barberos.Add(new Barbero { BarberiaId = barberia.Id, Nombre = "Diego", Especialidad = "Degradé" });
            barberia.WhatsApp = "59899000000";
            await db.SaveChangesAsync();
            logger.LogInformation("Barbería demo creada: /b/demo");
        }
    }
}
