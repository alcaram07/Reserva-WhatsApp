using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using ReservaBackend.Data;
using ReservaBackend.Dtos;
using ReservaBackend.Notificaciones;
using ReservaBackend.Reservas;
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
    private readonly IReservaService _reservas;
    private readonly IAvisosDeReserva _avisos;

    public PublicoController(ReservaDbContext db, ITenantContext tenant, IReservaService reservas, IAvisosDeReserva avisos)
    {
        _db = db;
        _tenant = tenant;
        _reservas = reservas;
        _avisos = avisos;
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
            // true: el servidor avisa solo a la barbería (sin depender de que el cliente toque «Enviar» en WhatsApp).
            avisoAutomatico = _avisos.Habilitado && !string.IsNullOrWhiteSpace(barberia.WhatsApp),
            servicios,
            barberos,
            horarios,
        });
    }

    [HttpGet("ocupacion")]
    public async Task<IActionResult> GetOcupacion([FromQuery] string fecha)
    {
        if (!ReservaService.FechaValida(fecha, out _)) return BadRequest(new { error = "Fecha inválida (aaaa-mm-dd)." });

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
        var resultado = await _reservas.CrearAsync(request);
        return resultado.Estado switch
        {
            EstadoReserva.Creada => Ok(new { success = true, id = resultado.Id }),
            EstadoReserva.SinCupo => Conflict(new { error = resultado.Error }),
            _ => BadRequest(new { error = resultado.Error }),
        };
    }
}
