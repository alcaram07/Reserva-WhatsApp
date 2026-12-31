using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using ReservaBackend.Data;

namespace ReservaBackend.Invitaciones;

public record InvitacionCreada(string Token, DateTime ExpiraEn);
public record InvitacionInfo(string Email, string? NombreBarberia, DateTime ExpiraEn);

public enum EstadoAceptacion { Aceptada, NoValida, BarberiaDesactivada }
public record ResultadoAceptacion(EstadoAceptacion Estado, Usuario? Usuario = null, Barberia? Barberia = null);

/// <summary>Invitaciones por enlace: el dueño elige su propia contraseña y el superadmin nunca la conoce.</summary>
public interface IInvitacionService
{
    /// <summary>Genera un enlace nuevo y anula los anteriores todavía pendientes de ese usuario.</summary>
    Task<InvitacionCreada> CrearAsync(Usuario usuario, CancellationToken ct = default);

    /// <summary>Datos para mostrar en la pantalla de la invitación, o null si el código no sirve (no existe, venció o ya se usó).</summary>
    Task<InvitacionInfo?> ConsultarAsync(string token, CancellationToken ct = default);

    /// <summary>Fija la contraseña del dueño y consume el enlace. Dos personas a la vez: solo una lo logra.</summary>
    Task<ResultadoAceptacion> AceptarAsync(string token, string password, CancellationToken ct = default);
}

public class InvitacionService : IInvitacionService
{
    public static readonly TimeSpan Validez = TimeSpan.FromDays(7);

    private readonly ReservaDbContext _db;
    private readonly IPasswordHasher<Usuario> _hasher;
    private readonly TimeProvider _time;

    public InvitacionService(ReservaDbContext db, IPasswordHasher<Usuario> hasher, TimeProvider time)
    {
        _db = db;
        _hasher = hasher;
        _time = time;
    }

    public async Task<InvitacionCreada> CrearAsync(Usuario usuario, CancellationToken ct = default)
    {
        var ahora = _time.GetUtcNow().UtcDateTime;
        var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var expira = ahora.Add(Validez);

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        await _db.Invitaciones
            .Where(i => i.UsuarioId == usuario.Id && i.ConsumidaEn == null)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.ConsumidaEn, ahora), ct);
        _db.Invitaciones.Add(new Invitacion { UsuarioId = usuario.Id, TokenHash = Hash(token), CreadaEn = ahora, ExpiraEn = expira });
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new InvitacionCreada(token, expira);
    }

    public async Task<InvitacionInfo?> ConsultarAsync(string token, CancellationToken ct = default)
    {
        var hash = Hash(token);
        var ahora = _time.GetUtcNow().UtcDateTime;
        var inv = await _db.Invitaciones.AsNoTracking()
            .Where(i => i.TokenHash == hash && i.ConsumidaEn == null && i.ExpiraEn > ahora)
            .Select(i => new { i.Usuario!.Email, Barberia = i.Usuario.Barberia == null ? null : i.Usuario.Barberia.Nombre, i.ExpiraEn })
            .FirstOrDefaultAsync(ct);
        return inv is null ? null : new InvitacionInfo(inv.Email, inv.Barberia, inv.ExpiraEn);
    }

    public async Task<ResultadoAceptacion> AceptarAsync(string token, string password, CancellationToken ct = default)
    {
        var hash = Hash(token);
        var ahora = _time.GetUtcNow().UtcDateTime;

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var inv = await _db.Invitaciones
            .Include(i => i.Usuario).ThenInclude(u => u!.Barberia)
            .FirstOrDefaultAsync(i => i.TokenHash == hash && i.ConsumidaEn == null && i.ExpiraEn > ahora, ct);
        if (inv?.Usuario is not { Rol: Roles.Admin } usuario) return new ResultadoAceptacion(EstadoAceptacion.NoValida);
        if (usuario.Barberia is { Activa: false }) return new ResultadoAceptacion(EstadoAceptacion.BarberiaDesactivada);

        // El enlace se consume con una condición: si dos personas aceptan a la vez, solo una afecta la fila.
        var filas = await _db.Invitaciones
            .Where(i => i.Id == inv.Id && i.ConsumidaEn == null)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.ConsumidaEn, ahora), ct);
        if (filas == 0) return new ResultadoAceptacion(EstadoAceptacion.NoValida);

        usuario.PasswordHash = _hasher.HashPassword(usuario, password);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new ResultadoAceptacion(EstadoAceptacion.Aceptada, usuario, usuario.Barberia);
    }

    /// <summary>SHA-256 en hexadecimal: el código tiene 256 bits aleatorios, así que no hace falta un hash lento.</summary>
    private static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
