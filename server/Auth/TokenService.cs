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

    public string Crear(Usuario usuario, Barberia? barberia)
    {
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, usuario.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, usuario.Email),
            new(ClaimRole, usuario.Rol),
        };
        if (barberia is not null)
        {
            claims.Add(new Claim(ClaimBarberiaId, barberia.Id.ToString()));
            claims.Add(new Claim(ClaimSlug, barberia.Slug));
        }

        var token = new JwtSecurityToken(
            claims: claims,
            expires: DateTime.UtcNow.Add(Duracion),
            signingCredentials: new SigningCredentials(_key, SecurityAlgorithms.HmacSha256));

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
