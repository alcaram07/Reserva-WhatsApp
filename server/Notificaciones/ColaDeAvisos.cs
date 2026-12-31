using System.Threading.Channels;

namespace ReservaBackend.Notificaciones;

public class ColaDeAvisos : IAvisosDeReserva
{
    private readonly Channel<AvisoReserva> _canal = Channel.CreateBounded<AvisoReserva>(
        new BoundedChannelOptions(1000) { FullMode = BoundedChannelFullMode.Wait, SingleReader = true });
    private readonly ILogger<ColaDeAvisos> _logger;

    public ColaDeAvisos(bool habilitado, ILogger<ColaDeAvisos> logger)
    {
        Habilitado = habilitado;
        _logger = logger;
    }

    public bool Habilitado { get; }

    public ChannelReader<AvisoReserva> Lector => _canal.Reader;

    public void Encolar(AvisoReserva aviso)
    {
        if (!Habilitado) return;
        if (!_canal.Writer.TryWrite(aviso))
            _logger.LogWarning("La cola de avisos de WhatsApp está llena: se descarta un aviso");
    }
}
