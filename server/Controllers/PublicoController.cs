using System.Data;
using System.Globalization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using ReservaBackend.Data;
using ReservaBackend.Dtos;
using ReservaBackend.Tenancy;

namespace ReservaBackend.Controllers;

/// <summary>API pública de una barbería concreta: lo que ve el cliente final al reservar.</summary>
[ApiController]
[Route("api/b/{slug}")]
[ServiceFilter(typeof(TenantPorSlugFilter))]
public class PublicoController : ControllerBase
{
    private readonly ReservaDbContext _db;
    private readonly ITenantContext _tenant;

    public PublicoController(ReservaDbContext db, ITenantContext tenant)
    {
        _db = db;
        _tenant = tenant;
    }

    /// <summary>Todo lo necesario para pintar el flujo de reserva en una sola petición.</summary>
    [HttpGet]
    public async Task<IActionResult> GetInfo()
    {
        var barberia = await _db.Barberias.AsNoTracking().FirstAsync(b => b.Id == _tenant.BarberiaId);
        var servicios = await _db.Servicios.AsNoTracking().OrderBy(s => s.Id)
            .Select(s => new { s.Id, s.Nombre, s.Precio, s.Duracion }).ToListAsync();
        var barberos = await _db.Barberos.AsNoTracking().OrderBy(b => b.Id)
            .Select(b => new { b.Id, b.Nombre, b.Especialidad }).ToListAsync();
        var horarios = (await _db.Horarios.AsNoTracking().Select(h => new { h.Id, h.Hora }).ToListAsync())
            .OrderBy(h => h.Hora, StringComparer.Ordinal).ToList();

        return Ok(new
        {
            slug = barberia.Slug,
            nombreNegocio = barberia.Nombre,
            whatsapp = barberia.WhatsApp,
            prefijo = barberia.Prefijo,
            capacidad = barberia.Capacidad,
            servicios,
            barberos,
            horarios,
        });
    }

    [HttpGet("ocupacion")]
    public async Task<IActionResult> GetOcupacion([FromQuery] string fecha)
    {
        if (!FechaValida(fecha, out _)) return BadRequest(new { error = "Fecha inválida (aaaa-mm-dd)." });

        var ocupacion = await _db.Reservas.AsNoTracking()
            .Where(r => r.Fecha == fecha)
            .GroupBy(r => r.Hora)
            .Select(g => new { Hora = g.Key, Cantidad = g.Count() })
            .ToListAsync();
        return Ok(ocupacion);
    }

    [HttpPost("reservas")]
    [EnableRateLimiting("reservas")]
    public async Task<IActionResult> CrearReserva([FromBody] CrearReservaRequest request)
    {
        if (!FechaValida(request.Fecha, out var fecha))
            return BadRequest(new { error = "Fecha inválida (aaaa-mm-dd)." });

        // Margen de un día para no depender de la zona horaria del cliente ni del servidor.
        if (fecha < DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1))
            return BadRequest(new { error = "No se puede reservar en una fecha pasada." });

        var servicio = request.Servicio.Trim();
        var barbero = request.Barbero.Trim();
        if (!await _db.Servicios.AnyAsync(s => s.Nombre == servicio))
            return BadRequest(new { error = "El servicio elegido no existe." });
        if (!await _db.Barberos.AnyAsync(b => b.Nombre == barbero))
            return BadRequest(new { error = "El barbero elegido no existe." });
        if (!await _db.Horarios.AnyAsync(h => h.Hora == request.Hora))
            return BadRequest(new { error = "El horario elegido no está disponible." });

        var capacidad = await _db.Barberias.Where(b => b.Id == _tenant.BarberiaId).Select(b => b.Capacidad).FirstAsync();

        try
        {
            // Serializable: la comprobación de cupo y el insert son atómicos frente a reservas simultáneas.
            await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);

            var ocupados = await _db.Reservas.CountAsync(r => r.Fecha == request.Fecha && r.Hora == request.Hora);
            if (ocupados >= capacidad)
                return Conflict(new { error = "Lo sentimos, este horario acaba de completarse." });

            var reserva = new Reserva
            {
                Nombre = request.Nombre.Trim(),
                Telefono = request.Telefono.Trim(),
                Servicio = servicio,
                Barbero = barbero,
                Fecha = request.Fecha,
                Hora = request.Hora,
                FechaRegistro = DateTime.UtcNow,
            };
            _db.Reservas.Add(reserva);
            await _db.SaveChangesAsync();
            await tx.CommitAsync();

            return Ok(new { success = true, id = reserva.Id });
        }
        catch (Exception ex) when (EsConflictoDeConcurrencia(ex))
        {
            return Conflict(new { error = "Ese horario acaba de ocuparse. Probá de nuevo." });
        }
    }

    private static bool FechaValida(string? fecha, out DateOnly valor) =>
        DateOnly.TryParseExact(fecha, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out valor);

    // 40001 = serialization_failure, 40P01 = deadlock_detected (PostgreSQL).
    private static bool EsConflictoDeConcurrencia(Exception ex) =>
        ex is PostgresException { SqlState: "40001" or "40P01" } ||
        ex.InnerException is PostgresException { SqlState: "40001" or "40P01" };
}
