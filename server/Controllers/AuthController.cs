using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using ReservaBackend.Auth;
using ReservaBackend.Data;
using ReservaBackend.Dtos;

namespace ReservaBackend.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly ReservaDbContext _db;
    private readonly IPasswordHasher<Usuario> _hasher;
    private readonly ITokenService _tokens;

    public AuthController(ReservaDbContext db, IPasswordHasher<Usuario> hasher, ITokenService tokens)
    {
        _db = db;
        _hasher = hasher;
        _tokens = tokens;
    }

    [HttpPost("login")]
    [EnableRateLimiting("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var usuario = await _db.Usuarios.Include(u => u.Barberia).FirstOrDefaultAsync(u => u.Email == email);

        // Se verifica un hash también cuando el usuario no existe, para no delatarlo por el tiempo de respuesta.
        // Sin contraseña todavía (invitación pendiente) no se puede entrar: mismo trato que un usuario inexistente.
        var tieneClave = usuario?.PasswordHash is not null;
        var resultado = tieneClave
            ? _hasher.VerifyHashedPassword(usuario!, usuario!.PasswordHash!, request.Password)
            : _hasher.VerifyHashedPassword(new Usuario(), HashFalso, request.Password);

        if (usuario is null || !tieneClave || resultado == PasswordVerificationResult.Failed)
            return Unauthorized(new { error = "Credenciales incorrectas." });

        Barberia? barberia = null;
        if (usuario.Rol == Roles.Admin)
        {
            barberia = usuario.Barberia;
            // Si indican una barbería, el usuario debe pertenecer a esa (mismo mensaje para no revelar nada).
            var slug = request.Slug?.Trim().ToLowerInvariant();
            if (barberia is null || (!string.IsNullOrEmpty(slug) && slug != barberia.Slug))
                return Unauthorized(new { error = "Credenciales incorrectas." });
            if (!barberia.Activa)
                return StatusCode(403, new { error = "Esta barbería está desactivada." });
        }

        if (resultado == PasswordVerificationResult.SuccessRehashNeeded)
        {
            usuario.PasswordHash = _hasher.HashPassword(usuario, request.Password);
            await _db.SaveChangesAsync();
        }

        return Ok(new
        {
            token = _tokens.Crear(usuario, barberia),
            rol = usuario.Rol,
            email = usuario.Email,
            slug = barberia?.Slug,
            nombreNegocio = barberia?.Nombre,
        });
    }

    private static readonly string HashFalso = new PasswordHasher<Usuario>().HashPassword(new Usuario(), "contraseña-falsa-para-igualar-tiempos");
}
