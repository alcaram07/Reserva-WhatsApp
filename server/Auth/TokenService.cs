using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using ReservaBackend.Data;

namespace ReservaBackend.Auth;

public class TokenService
{
    public const string ClaimBarberiaId = "barberia_id";
    public const string ClaimSlug = "slug";
    public const string ClaimRole = "role";

    private static readonly TimeSpan Duracion = TimeSpan.FromHours(12);

    private readonly SymmetricSecurityKey _key;

    public TokenService(string secret)
    {
        _key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
    }

    public SymmetricSecurityKey Key => _key;

    public const string ClaimImpersonado = "impersonado";
    private static readonly TimeSpan DuracionImpersonado = TimeSpan.FromHours(2);

    public string Crear(Usuario usuario, Barberia? barberia) => Emitir(usuario, usuario.Rol, barberia, false);

    /// <summary>
    /// Token con rol admin de una barbería para que el superadmin la configure. Dura menos que uno normal y lleva
    /// el claim <c>impersonado</c>; el <c>sub</c> y el email siguen siendo los del superadmin (queda trazable).
    /// </summary>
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
            expires: DateTime.UtcNow.Add(impersonado ? DuracionImpersonado : Duracion),
            signingCredentials: new SigningCredentials(_key, SecurityAlgorithms.HmacSha256));

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
