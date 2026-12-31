using System.Data;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ReservaBackend.Data;
using ReservaBackend.Dtos;
using ReservaBackend.Notificaciones;
using ReservaBackend.Tenancy;

namespace ReservaBackend.Reservas;

public enum EstadoReserva { Creada, Invalida, SinCupo }

/// <summary>Resultado de intentar reservar: el controlador solo lo traduce a HTTP.</summary>
public record ResultadoReserva(EstadoReserva Estado, int? Id = null, string? Error = null)
{
    public static ResultadoReserva Creada(int id) => new(EstadoReserva.Creada, id);
    public static ResultadoReserva Invalida(string error) => new(EstadoReserva.Invalida, Error: error);
    public static ResultadoReserva SinCupo(string error) => new(EstadoReserva.SinCupo, Error: error);
}

/// <summary>Reglas para reservar un turno en la barbería de la petición actual.</summary>
public interface IReservaService
{
    Task<ResultadoReserva> CrearAsync(CrearReservaRequest request, CancellationToken ct = default);
}

/// <summary>Dice si una excepción de la base de datos es un choque de concurrencia (otro cliente ganó el turno).</summary>
public interface IDetectorDeConcurrencia
{
    bool EsConflicto(Exception ex);
}

public class ReservaService : IReservaService
{
    public const string FormatoFecha = "yyyy-MM-dd";

    private readonly ReservaDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly TimeProvider _time;
    private readonly IDetectorDeConcurrencia _concurrencia;
    private readonly IAvisosDeReserva _avisos;

    public ReservaService(ReservaDbContext db, ITenantContext tenant, TimeProvider time, IDetectorDeConcurrencia concurrencia, IAvisosDeReserva avisos)
    {
        _db = db;
        _tenant = tenant;
        _time = time;
        _concurrencia = concurrencia;
        _avisos = avisos;
    }

    public static bool FechaValida(string? fecha, out DateOnly valor) =>
        DateOnly.TryParseExact(fecha, FormatoFecha, CultureInfo.InvariantCulture, DateTimeStyles.None, out valor);

    public async Task<ResultadoReserva> CrearAsync(CrearReservaRequest request, CancellationToken ct = default)
    {
        if (!FechaValida(request.Fecha, out var fecha))
            return ResultadoReserva.Invalida("Fecha inválida (aaaa-mm-dd).");

        // Margen de un día para no depender de la zona horaria del cliente ni del servidor.
        var ahora = _time.GetUtcNow();
        if (fecha < DateOnly.FromDateTime(ahora.UtcDateTime).AddDays(-1))
            return ResultadoReserva.Invalida("No se puede reservar en una fecha pasada.");

        var servicio = request.Servicio.Trim();
        var barbero = request.Barbero.Trim();
        if (!await _db.Servicios.AnyAsync(s => s.Nombre == servicio, ct))
            return ResultadoReserva.Invalida("El servicio elegido no existe.");
        if (!await _db.Barberos.AnyAsync(b => b.Nombre == barbero, ct))
            return ResultadoReserva.Invalida("El barbero elegido no existe.");
        if (!await _db.Horarios.AnyAsync(h => h.Hora == request.Hora, ct))
            return ResultadoReserva.Invalida("El horario elegido no está disponible.");

        var barberia = await _db.Barberias.Where(b => b.Id == _tenant.BarberiaId)
            .Select(b => new { b.Capacidad, b.Nombre, b.WhatsApp }).FirstAsync(ct);
        var capacidad = barberia.Capacidad;

        try
        {
            // Serializable: la comprobación de cupo y el insert son atómicos frente a reservas simultáneas.
            await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

            var ocupados = await _db.Reservas.CountAsync(r => r.Fecha == request.Fecha && r.Hora == request.Hora, ct);
            if (ocupados >= capacidad)
                return ResultadoReserva.SinCupo("Lo sentimos, este horario acaba de completarse.");

            var reserva = new Reserva
            {
                Nombre = request.Nombre.Trim(),
                Telefono = request.Telefono.Trim(),
                Servicio = servicio,
                Barbero = barbero,
                Fecha = request.Fecha,
                Hora = request.Hora,
                FechaRegistro = ahora.UtcDateTime,
            };
            _db.Reservas.Add(reserva);
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            // Ya está guardada: el aviso va a una cola y nunca demora ni rompe la reserva.
            if (!string.IsNullOrWhiteSpace(barberia.WhatsApp))
                _avisos.Encolar(new AvisoReserva(barberia.Nombre, barberia.WhatsApp, reserva.Nombre, reserva.Telefono, servicio, barbero, reserva.Fecha, reserva.Hora));

            return ResultadoReserva.Creada(reserva.Id);
        }
        catch (Exception ex) when (_concurrencia.EsConflicto(ex))
        {
            return ResultadoReserva.SinCupo("Ese horario acaba de ocuparse. Probá de nuevo.");
        }
    }
}
