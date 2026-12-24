using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReservaBackend.Data;
using ReservaBackend.Dtos;
using ReservaBackend.Tenancy;

namespace ReservaBackend.Controllers;

/// <summary>Base de la API de administración de una barbería: exige rol admin y fija el tenant desde el JWT.</summary>
[ApiController]
[Authorize(Roles = Roles.Admin)]
[ServiceFilter(typeof(TenantPorClaimFilter))]
public abstract class AdminControllerBase : ControllerBase
{
    protected readonly ReservaDbContext Db;
    protected readonly ITenantContext Tenant;

    protected AdminControllerBase(ReservaDbContext db, ITenantContext tenant)
    {
        Db = db;
        Tenant = tenant;
    }
}

[Route("api/admin/reservas")]
public class AdminReservasController : AdminControllerBase
{
    public AdminReservasController(ReservaDbContext db, ITenantContext tenant) : base(db, tenant) { }

    [HttpGet]
    public async Task<IActionResult> Listar() =>
        Ok(await Db.Reservas.AsNoTracking()
            .OrderByDescending(r => r.Fecha).ThenBy(r => r.Hora)
            .Take(500)
            .ToListAsync());

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Cancelar(int id)
    {
        var reserva = await Db.Reservas.FindAsync(id);
        if (reserva is null) return NotFound(new { error = "Reserva no encontrada." });
        Db.Reservas.Remove(reserva);
        await Db.SaveChangesAsync();
        return Ok(new { success = true });
    }
}

[Route("api/admin/servicios")]
public class AdminServiciosController : AdminControllerBase
{
    public AdminServiciosController(ReservaDbContext db, ITenantContext tenant) : base(db, tenant) { }

    [HttpGet]
    public async Task<IActionResult> Listar() =>
        Ok(await Db.Servicios.AsNoTracking().OrderBy(s => s.Id).ToListAsync());

    [HttpPost]
    public async Task<IActionResult> Crear([FromBody] ServicioRequest request)
    {
        var servicio = new Servicio { Nombre = request.Nombre.Trim(), Precio = request.Precio.Trim(), Duracion = request.Duracion.Trim() };
        Db.Servicios.Add(servicio);
        await Db.SaveChangesAsync();
        return Ok(servicio);
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Editar(int id, [FromBody] ServicioRequest request)
    {
        var servicio = await Db.Servicios.FindAsync(id);
        if (servicio is null) return NotFound(new { error = "Servicio no encontrado." });
        servicio.Nombre = request.Nombre.Trim();
        servicio.Precio = request.Precio.Trim();
        servicio.Duracion = request.Duracion.Trim();
        await Db.SaveChangesAsync();
        return Ok(servicio);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Eliminar(int id)
    {
        var servicio = await Db.Servicios.FindAsync(id);
        if (servicio is null) return NotFound(new { error = "Servicio no encontrado." });
        Db.Servicios.Remove(servicio);
        await Db.SaveChangesAsync();
        return Ok(new { success = true });
    }
}

[Route("api/admin/barberos")]
public class AdminBarberosController : AdminControllerBase
{
    public AdminBarberosController(ReservaDbContext db, ITenantContext tenant) : base(db, tenant) { }

    [HttpGet]
    public async Task<IActionResult> Listar() =>
        Ok(await Db.Barberos.AsNoTracking().OrderBy(b => b.Id).ToListAsync());

    [HttpPost]
    public async Task<IActionResult> Crear([FromBody] BarberoRequest request)
    {
        var barbero = new Barbero { Nombre = request.Nombre.Trim(), Especialidad = request.Especialidad?.Trim() ?? "" };
        Db.Barberos.Add(barbero);
        await Db.SaveChangesAsync();
        return Ok(barbero);
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Editar(int id, [FromBody] BarberoRequest request)
    {
        var barbero = await Db.Barberos.FindAsync(id);
        if (barbero is null) return NotFound(new { error = "Barbero no encontrado." });
        barbero.Nombre = request.Nombre.Trim();
        barbero.Especialidad = request.Especialidad?.Trim() ?? "";
        await Db.SaveChangesAsync();
        return Ok(barbero);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Eliminar(int id)
    {
        var barbero = await Db.Barberos.FindAsync(id);
        if (barbero is null) return NotFound(new { error = "Barbero no encontrado." });
        Db.Barberos.Remove(barbero);
        await Db.SaveChangesAsync();
        return Ok(new { success = true });
    }
}

[Route("api/admin/horarios")]
public class AdminHorariosController : AdminControllerBase
{
    public AdminHorariosController(ReservaDbContext db, ITenantContext tenant) : base(db, tenant) { }

    [HttpPost]
    public async Task<IActionResult> Crear([FromBody] HorarioRequest request)
    {
        if (await Db.Horarios.AnyAsync(h => h.Hora == request.Hora))
            return Conflict(new { error = "Ese horario ya existe." });

        var horario = new Horario { Hora = request.Hora };
        Db.Horarios.Add(horario);
        await Db.SaveChangesAsync();
        return Ok(new { horario.Id, horario.Hora });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Eliminar(int id)
    {
        var horario = await Db.Horarios.FindAsync(id);
        if (horario is null) return NotFound(new { error = "Horario no encontrado." });
        Db.Horarios.Remove(horario);
        await Db.SaveChangesAsync();
        return Ok(new { success = true });
    }
}

[Route("api/admin/config")]
public class AdminConfigController : AdminControllerBase
{
    public AdminConfigController(ReservaDbContext db, ITenantContext tenant) : base(db, tenant) { }

    [HttpGet]
    public async Task<IActionResult> Obtener()
    {
        var b = await Db.Barberias.AsNoTracking().FirstAsync(x => x.Id == Tenant.BarberiaId);
        return Ok(new { nombreNegocio = b.Nombre, whatsapp = b.WhatsApp, prefijo = b.Prefijo, capacidad = b.Capacidad, slug = b.Slug });
    }

    [HttpPut]
    public async Task<IActionResult> Guardar([FromBody] ConfigRequest request)
    {
        var b = await Db.Barberias.FirstAsync(x => x.Id == Tenant.BarberiaId);
        b.Nombre = request.NombreNegocio.Trim();
        b.WhatsApp = request.WhatsApp;
        b.Prefijo = request.Prefijo;
        b.Capacidad = request.Capacidad;
        await Db.SaveChangesAsync();
        return Ok(new { success = true });
    }
}
