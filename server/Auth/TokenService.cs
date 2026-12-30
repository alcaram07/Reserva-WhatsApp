using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using ReservaBackend.Data;

namespace ReservaBackend.Auth;

/// <summary>Emite los JWT de la API. Los controladores dependen de esto, no de la implementación.</summary>
public interface ITokenService
{
    string Crear(Usuario usuario, Barberia? barberia);

    /// <summary>
    /// Token con rol admin de una barbería para que el superadmin la configure. Dura menos que uno normal y lleva
    /// el claim <c>impersonado</c>; el <c>sub</c> y el email siguen siendo los del superadmin (queda trazable).
    /// </summary>
    string CrearComoSuperadmin(Usuario superadmin, Barberia barberia);
}

public class TokenService : ITokenService
{
    public const string ClaimBarberiaId = "barberia_id";
    public const string ClaimSlug = "slug";
    public const string ClaimRole = "role";
    public const string ClaimImpersonado = "impersonado";

    private static readonly TimeSpan Duracion = TimeSpan.FromHours(12);
    private static readonly TimeSpan DuracionImpersonado = TimeSpan.FromHours(2);

    private readonly SymmetricSecurityKey _key;
    private readonly TimeProvider _time;

    public TokenService(SymmetricSecurityKey key, TimeProvider time)
    {
        _key = key;
        _time = time;
    }

    /// <summary>Clave de firma a partir del secreto configurado; la usan tanto la emisión como la validación del JWT.</summary>
    public static SymmetricSecurityKey CrearClave(string secret) => new(Encoding.UTF8.GetBytes(secret));

    public string Crear(Usuario usuario, Barberia? barberia) => Emitir(usuario, usuario.Rol, barberia, false);

    public string CrearComoSuperadmin(Usuario superadmin, Barberia barberia) => Emitir(superadmin, Roles.Admin, barberia, true);

    private string Emitir(Usuario usuario, string rol, Barberia? barberia, bool impersonado)
    {
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, usuario.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, usuario.Email),
            new(ClaimRole, rol),
        };
        if (barberia is not null)
        {
            claims.Add(new Claim(ClaimBarberiaId, barberia.Id.ToString()));
            claims.Add(new Claim(ClaimSlug, barberia.Slug));
        }
        if (impersonado) claims.Add(new Claim(ClaimImpersonado, "true"));

        var token = new JwtSecurityToken(
            claims: claims,
            expires: _time.GetUtcNow().UtcDateTime.Add(impersonado ? DuracionImpersonado : Duracion),
            signingCredentials: new SigningCredentials(_key, SecurityAlgorithms.HmacSha256));

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
