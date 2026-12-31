using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace ReservaBackend.Data;

/// <summary>Crea una barbería con su usuario admin y los datos iniciales (servicios y horarios por defecto).</summary>
public static class BarberiaAlta
{
    public static async Task<Barberia> CrearAsync(
        ReservaDbContext db, IPasswordHasher<Usuario> hasher, TimeProvider time,
        string nombre, string slug, string adminEmail, string? adminPassword, string? primerBarbero = null)
    {
        await using var tx = await db.Database.BeginTransactionAsync();

        var barberia = new Barberia
        {
            Nombre = nombre.Trim(),
            Slug = slug,
            Prefijo = "598",
            Capacidad = 1,
            Activa = true,
            FechaCreacion = time.GetUtcNow().UtcDateTime,
        };
        db.Barberias.Add(barberia);
        await db.SaveChangesAsync();

        var usuario = new Usuario { Email = adminEmail, Rol = Roles.Admin, BarberiaId = barberia.Id };
        // Sin contraseña, el dueño la elige al aceptar la invitación (el que llama genera el enlace).
        if (!string.IsNullOrEmpty(adminPassword))
            usuario.PasswordHash = hasher.HashPassword(usuario, adminPassword);
        db.Usuarios.Add(usuario);

        db.Servicios.AddRange(
            new Servicio { BarberiaId = barberia.Id, Nombre = "Corte de Cabello", Precio = "$2000", Duracion = "45 min" },
            new Servicio { BarberiaId = barberia.Id, Nombre = "Barba y Perfilado", Precio = "$1500", Duracion = "30 min" },
            new Servicio { BarberiaId = barberia.Id, Nombre = "Combo Corte + Barba", Precio = "$3000", Duracion = "75 min" });

        if (!string.IsNullOrWhiteSpace(primerBarbero))
            db.Barberos.Add(new Barbero { BarberiaId = barberia.Id, Nombre = primerBarbero.Trim(), Especialidad = "" });

        foreach (var hora in new[] { "09:00", "10:00", "11:00", "15:00", "16:00", "17:00" })
            db.Horarios.Add(new Horario { BarberiaId = barberia.Id, Hora = hora });

        await db.SaveChangesAsync();
        await tx.CommitAsync();
        return barberia;
    }
}
