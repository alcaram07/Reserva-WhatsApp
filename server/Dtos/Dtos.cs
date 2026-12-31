using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;

namespace ReservaBackend.Dtos;

public record LoginRequest(
    [Required, EmailAddress, MaxLength(200)] string Email,
    [Required, MaxLength(200)] string Password,
    [MaxLength(40)] string? Slug);

public record CrearReservaRequest(
    [Required, StringLength(100, MinimumLength = 3)] string Nombre,
    [Required, RegularExpression(@"^[0-9+\-\s()]{6,25}$", ErrorMessage = "Teléfono inválido.")] string Telefono,
    [Required, MaxLength(100)] string Servicio,
    [Required, MaxLength(100)] string Barbero,
    [Required, RegularExpression(@"^\d{4}-\d{2}-\d{2}$", ErrorMessage = "Fecha inválida (aaaa-mm-dd).")] string Fecha,
    [Required, RegularExpression(@"^\d{2}:\d{2}$", ErrorMessage = "Hora inválida (hh:mm).")] string Hora);

public record ServicioRequest(
    [Required, StringLength(100, MinimumLength = 2)] string Nombre,
    [Required, MaxLength(30)] string Precio,
    [Required, MaxLength(30)] string Duracion);

public record BarberoRequest(
    [Required, StringLength(100, MinimumLength = 2)] string Nombre,
    [MaxLength(100)] string? Especialidad);

public record HorarioRequest(
    [Required, RegularExpression(@"^([01]\d|2[0-3]):[0-5]\d$", ErrorMessage = "Hora inválida (hh:mm).")] string Hora);

public record ConfigRequest(
    [Required, StringLength(100, MinimumLength = 2)] string NombreNegocio,
    [Required, RegularExpression(@"^\d{6,18}$", ErrorMessage = "El WhatsApp debe tener solo dígitos, con código de país.")] string WhatsApp,
    [Required, RegularExpression(@"^\d{1,4}$", ErrorMessage = "Prefijo inválido.")] string Prefijo,
    [Range(1, 100)] int Capacidad);

public record CrearBarberiaRequest(
    [Required, StringLength(100, MinimumLength = 2)] string Nombre,
    [Required] string Slug,
    [Required, EmailAddress, MaxLength(200)] string AdminEmail,
    [MinLength(8), MaxLength(200)] string? AdminPassword = null,
    [StringLength(100, MinimumLength = 2)] string? Barbero = null);

public record AceptarInvitacionRequest([Required, MinLength(8), MaxLength(200)] string Password);

public record EditarBarberiaRequest(
    [Required] string Slug,
    [Required, EmailAddress, MaxLength(200)] string AdminEmail);

public record CambiarPasswordRequest([Required, MinLength(8), MaxLength(200)] string Password);

public record ActivaRequest(bool Activa);

public static partial class SlugRules
{
    private static readonly HashSet<string> Reservados = new(StringComparer.OrdinalIgnoreCase)
    {
        "admin", "super", "login", "api", "b", "health", "assets", "static", "www", "app"
    };

    [GeneratedRegex(@"^[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex Formato();

    public static string? Validar(string slug)
    {
        if (slug.Length is < 3 or > 40) return "El slug debe tener entre 3 y 40 caracteres.";
        if (!Formato().IsMatch(slug)) return "El slug solo admite minúsculas, números y guiones (sin guiones al inicio, al final ni dobles).";
        if (Reservados.Contains(slug)) return "Ese slug está reservado.";
        return null;
    }
}
