using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ReservaBackend.Auth;
using ReservaBackend.Dtos;
using ReservaBackend.Invitaciones;

namespace ReservaBackend.Controllers;

/// <summary>Pantalla pública de la invitación: el dueño abre el enlace y elige su contraseña.</summary>
[ApiController]
[Route("api/auth/invitacion")]
public class InvitacionesController : ControllerBase
{
    private const string MensajeNoValida = "La invitación no es válida o ya venció. Pedí una nueva a quien te dio de alta.";
    // Los códigos reales miden 43 caracteres; algo mucho más largo no puede ser uno.
    private const int LargoMaximoToken = 100;

    private readonly IInvitacionService _invitaciones;
    private readonly ITokenService _tokens;

    public InvitacionesController(IInvitacionService invitaciones, ITokenService tokens)
    {
        _invitaciones = invitaciones;
        _tokens = tokens;
    }

    [HttpGet("{token}")]
    [EnableRateLimiting("login")]
    public async Task<IActionResult> Consultar(string token)
    {
        var info = token.Length > LargoMaximoToken ? null : await _invitaciones.ConsultarAsync(token);
        if (info is null) return NotFound(new { error = MensajeNoValida });
        return Ok(new { email = info.Email, nombreNegocio = info.NombreBarberia, expiraEn = info.ExpiraEn });
    }

    [HttpPost("{token}/aceptar")]
    [EnableRateLimiting("login")]
    public async Task<IActionResult> Aceptar(string token, [FromBody] AceptarInvitacionRequest request)
    {
        if (token.Length > LargoMaximoToken) return NotFound(new { error = MensajeNoValida });

        var resultado = await _invitaciones.AceptarAsync(token, request.Password);
        switch (resultado.Estado)
        {
            case EstadoAceptacion.BarberiaDesactivada:
                return StatusCode(403, new { error = "Esta barbería está desactivada." });
            case EstadoAceptacion.Aceptada:
                var usuario = resultado.Usuario!;
                // Misma respuesta que el login: el dueño queda con la sesión iniciada.
                return Ok(new
                {
                    token = _tokens.Crear(usuario, resultado.Barberia),
                    rol = usuario.Rol,
                    email = usuario.Email,
                    slug = resultado.Barberia?.Slug,
                    nombreNegocio = resultado.Barberia?.Nombre,
                });
            default:
                return NotFound(new { error = MensajeNoValida });
        }
    }
}
