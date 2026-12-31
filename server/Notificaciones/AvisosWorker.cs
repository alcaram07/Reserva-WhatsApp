namespace ReservaBackend.Notificaciones;

/// <summary>Saca los avisos de la cola y los envía; si falla algo pasajero, reintenta unas veces y después lo deja en el log.</summary>
public class AvisosWorker : BackgroundService
{
    private static readonly TimeSpan[] EsperaEntreIntentos = [TimeSpan.FromSeconds(2), TimeSpan.FromSeconds(10)];

    private readonly ColaDeAvisos _cola;
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<AvisosWorker> _logger;
    private readonly TimeSpan[] _esperas;

    public AvisosWorker(ColaDeAvisos cola, IServiceScopeFactory scopes, ILogger<AvisosWorker> logger, TimeSpan[]? esperas = null)
    {
        _cola = cola;
        _scopes = scopes;
        _logger = logger;
        _esperas = esperas ?? EsperaEntreIntentos;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var aviso in _cola.Lector.ReadAllAsync(stoppingToken))
                await ProcesarAsync(aviso, stoppingToken);
        }
        catch (OperationCanceledException)
        {
            // Apagado de la app.
        }
    }

    private async Task ProcesarAsync(AvisoReserva aviso, CancellationToken ct)
    {
        for (var intento = 0; ; intento++)
        {
            ResultadoEnvio resultado;
            try
            {
                using var scope = _scopes.CreateScope();
                resultado = await scope.ServiceProvider.GetRequiredService<IWhatsAppNotifier>().EnviarAsync(aviso, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Error inesperado al enviar un aviso de WhatsApp");
                resultado = ResultadoEnvio.Reintentar;
            }

            if (resultado == ResultadoEnvio.Enviado) return;
            if (resultado == ResultadoEnvio.Descartar || intento >= _esperas.Length)
            {
                _logger.LogWarning("No se pudo enviar el aviso de WhatsApp de una reserva en {Barberia}; la barbería no recibió el mensaje automático", aviso.NombreBarberia);
                return;
            }
            await Task.Delay(_esperas[intento], ct);
        }
    }
}
