using System.IdentityModel.Tokens.Jwt;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReservaBackend.Auth;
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
    private readonly ITokenService _tokens;
    private readonly TimeProvider _time;
    private readonly ILogger<SuperController> _logger;

    public SuperController(ReservaDbContext db, IPasswordHasher<Usuario> hasher, ITokenService tokens, TimeProvider time, ILogger<SuperController> logger)
    {
        _db = db;
        _hasher = hasher;
        _tokens = tokens;
        _time = time;
        _logger = logger;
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
        // Estado de configuración: sin barberos, servicios u horarios los clientes no pueden reservar.
        var barberos = await ContarPorBarberia(_db.Barberos);
        var servicios = await ContarPorBarberia(_db.Servicios);
        var horarios = await ContarPorBarberia(_db.Horarios);

        return Ok(barberias.Select(b => new
        {
            b.Id, b.Slug, b.Nombre, b.Activa, b.FechaCreacion,
            adminEmail = admins.FirstOrDefault(a => a.BarberiaId == b.Id)?.Email,
            reservas = reservas.FirstOrDefault(r => r.BarberiaId == b.Id)?.Total ?? 0,
            barberos = barberos.GetValueOrDefault(b.Id),
            servicios = servicios.GetValueOrDefault(b.Id),
            horarios = horarios.GetValueOrDefault(b.Id),
            whatsappConfigurado = !string.IsNullOrWhiteSpace(b.WhatsApp),
        }));
    }

    /// <summary>Cuenta filas por barbería saltando el filtro de tenant (el superadmin ve todas).</summary>
    private static async Task<Dictionary<int, int>> ContarPorBarberia<T>(IQueryable<T> set) where T : class, ITenantEntity =>
        await set.IgnoreQueryFilters().AsNoTracking()
            .GroupBy(e => e.BarberiaId).Select(g => new { g.Key, Total = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Total);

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

        var barberia = await BarberiaAlta.CrearAsync(_db, _hasher, _time, request.Nombre, slug, email, request.AdminPassword, request.Barbero);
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

    /// <summary>
    /// El superadmin obtiene un token de admin de esa barbería para configurarla (barberos, servicios, horarios).
    /// Dura 2 h, lleva el claim <c>impersonado</c> y queda registrado en el log.
    /// </summary>
    [HttpPost("{id:int}/entrar")]
    public async Task<IActionResult> Entrar(int id)
    {
        var barberia = await _db.Barberias.FindAsync(id);
        if (barberia is null) return NotFound(new { error = "Barbería no encontrada." });
        if (!barberia.Activa) return Conflict(new { error = "La barbería está desactivada. Reactívala antes de entrar." });

        if (!int.TryParse(User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value, out var superId))
            return Unauthorized(new { error = "Sesión inválida." });
        var superadmin = await _db.Usuarios.FirstOrDefaultAsync(u => u.Id == superId && u.Rol == Roles.SuperAdmin);
        if (superadmin is null) return Unauthorized(new { error = "Sesión inválida." });

        _logger.LogInformation("Superadmin {Email} entró como admin a la barbería {Slug} (id {Id})", superadmin.Email, barberia.Slug, barberia.Id);
        return Ok(new
        {
            token = _tokens.CrearComoSuperadmin(superadmin, barberia),
            rol = Roles.Admin,
            email = superadmin.Email,
            slug = barberia.Slug,
            nombreNegocio = barberia.Nombre,
        });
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
