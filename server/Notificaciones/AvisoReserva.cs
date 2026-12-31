namespace ReservaBackend.Notificaciones;

/// <summary>Datos de una reserva nueva que hay que avisarle a la barbería.</summary>
public record AvisoReserva(
    string NombreBarberia,
    string WhatsAppBarberia,
    string Cliente,
    string TelefonoCliente,
    string Servicio,
    string Barbero,
    string Fecha,
    string Hora);

public enum ResultadoEnvio
{
    Enviado,
    /// <summary>Falla pasajera (red, límite, error de Meta): vale la pena probar de nuevo.</summary>
    Reintentar,
    /// <summary>Falla que no se arregla reintentando (token inválido, plantilla inexistente, número inválido).</summary>
    Descartar,
}

/// <summary>Envía el aviso de una reserva nueva al WhatsApp de la barbería.</summary>
public interface IWhatsAppNotifier
{
    Task<ResultadoEnvio> EnviarAsync(AvisoReserva aviso, CancellationToken ct = default);
}

/// <summary>
/// Cola de avisos pendientes. Guardar la reserva solo encola: el envío ocurre aparte, así que una caída de
/// WhatsApp nunca demora ni hace fallar una reserva.
/// </summary>
public interface IAvisosDeReserva
{
    /// <summary>true si hay credenciales de WhatsApp Cloud API configuradas y los avisos se envían solos.</summary>
    bool Habilitado { get; }

    void Encolar(AvisoReserva aviso);
}
