using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReservaBackend.Data;
using ReservaBackend.Dtos;

namespace ReservaBackend.Controllers;

/// <summary>Gestión de la plataforma: alta y baja de barberías. Solo superadmin.</summary>
[ApiController]
[Route("api/super/barberias")]
[Authorize(Roles = Roles.SuperAdmin)]
public class SuperController : ControllerBase
{
    private readonly ReservaDbContext _db;
    private readonly IPasswordHasher<Usuario> _hasher;

    public SuperController(ReservaDbContext db, IPasswordHasher<Usuario> hasher)
    {
        _db = db;
        _hasher = hasher;
    }

    [HttpGet]
    public async Task<IActionResult> Listar()
    {
        var barberias = await _db.Barberias.AsNoTracking().OrderBy(b => b.Id).ToListAsync();
        var admins = await _db.Usuarios.AsNoTracking()
            .Where(u => u.Rol == Roles.Admin && u.BarberiaId != null)
            .Select(u => new { u.BarberiaId, u.Email })
            .ToListAsync();
        var reservas = await _db.Reservas.IgnoreQueryFilters().AsNoTracking()
            .GroupBy(r => r.BarberiaId).Select(g => new { BarberiaId = g.Key, Total = g.Count() })
            .ToListAsync();

        return Ok(barberias.Select(b => new
        {
            b.Id, b.Slug, b.Nombre, b.Activa, b.FechaCreacion,
            adminEmail = admins.FirstOrDefault(a => a.BarberiaId == b.Id)?.Email,
            reservas = reservas.FirstOrDefault(r => r.BarberiaId == b.Id)?.Total ?? 0,
        }));
    }

    [HttpPost]
    public async Task<IActionResult> Crear([FromBody] CrearBarberiaRequest request)
    {
        var slug = request.Slug.Trim().ToLowerInvariant();
        var errorSlug = SlugRules.Validar(slug);
        if (errorSlug is not null) return BadRequest(new { error = errorSlug });

        var email = request.AdminEmail.Trim().ToLowerInvariant();
        if (await _db.Barberias.AnyAsync(b => b.Slug == slug))
            return Conflict(new { error = "Ya existe una barbería con ese slug." });
        if (await _db.Usuarios.AnyAsync(u => u.Email == email))
            return Conflict(new { error = "Ya existe un usuario con ese email." });

        var barberia = await BarberiaAlta.CrearAsync(_db, _hasher, request.Nombre, slug, email, request.AdminPassword);
        return Ok(new { barberia.Id, barberia.Slug, barberia.Nombre, barberia.Activa });
    }

    /// <summary>Corrige el slug (enlace público) y el email del admin. El token usa el id de la barbería, no el slug.</summary>
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Editar(int id, [FromBody] EditarBarberiaRequest request)
    {
        var slug = request.Slug.Trim().ToLowerInvariant();
        var errorSlug = SlugRules.Validar(slug);
        if (errorSlug is not null) return BadRequest(new { error = errorSlug });
        var email = request.AdminEmail.Trim().ToLowerInvariant();

        var barberia = await _db.Barberias.FindAsync(id);
        if (barberia is null) return NotFound(new { error = "Barbería no encontrada." });
        var admin = await _db.Usuarios.FirstOrDefaultAsync(u => u.BarberiaId == id && u.Rol == Roles.Admin);
        if (admin is null) return NotFound(new { error = "La barbería no tiene usuario admin." });

        if (await _db.Barberias.AnyAsync(b => b.Slug == slug && b.Id != id))
            return Conflict(new { error = "Ya existe una barbería con ese slug." });
        if (await _db.Usuarios.AnyAsync(u => u.Email == email && u.Id != admin.Id))
            return Conflict(new { error = "Ya existe un usuario con ese email." });

        barberia.Slug = slug;
        admin.Email = email;
        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            // Carrera con otro alta/edición: los índices únicos de Slug y Email son la última defensa.
            return Conflict(new { error = "El slug o el email ya están en uso." });
        }
        return Ok(new { barberia.Id, barberia.Slug, adminEmail = admin.Email });
    }

    [HttpPut("{id:int}/activa")]
    public async Task<IActionResult> SetActiva(int id, [FromBody] ActivaRequest request)
    {
        var barberia = await _db.Barberias.FindAsync(id);
        if (barberia is null) return NotFound(new { error = "Barbería no encontrada." });
        barberia.Activa = request.Activa;
        await _db.SaveChangesAsync();
        return Ok(new { barberia.Id, barberia.Activa });
    }

    /// <summary>Sin envío de correos todavía: el superadmin restablece la contraseña del admin de una barbería.</summary>
    [HttpPut("{id:int}/password")]
    public async Task<IActionResult> CambiarPassword(int id, [FromBody] CambiarPasswordRequest request)
    {
        var admin = await _db.Usuarios.FirstOrDefaultAsync(u => u.BarberiaId == id && u.Rol == Roles.Admin);
        if (admin is null) return NotFound(new { error = "La barbería no tiene usuario admin." });
        admin.PasswordHash = _hasher.HashPassword(admin, request.Password);
        await _db.SaveChangesAsync();
        return Ok(new { success = true });
    }
}
