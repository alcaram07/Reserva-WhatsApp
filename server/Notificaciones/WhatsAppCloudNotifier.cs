using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ReservaBackend.Notificaciones;

/// <summary>
/// Manda el aviso con una plantilla aprobada de la WhatsApp Cloud API. Variables de la plantilla, en orden:
/// 1 barbería, 2 cliente, 3 teléfono del cliente, 4 servicio, 5 barbero, 6 fecha (dd/mm/aaaa), 7 hora.
/// </summary>
public class WhatsAppCloudNotifier : IWhatsAppNotifier
{
    private readonly HttpClient _http;
    private readonly WhatsAppCloudOptions _opciones;
    private readonly ILogger<WhatsAppCloudNotifier> _logger;

    public WhatsAppCloudNotifier(HttpClient http, WhatsAppCloudOptions opciones, ILogger<WhatsAppCloudNotifier> logger)
    {
        _http = http;
        _opciones = opciones;
        _logger = logger;
    }

    public async Task<ResultadoEnvio> EnviarAsync(AvisoReserva aviso, CancellationToken ct = default)
    {
        var destino = new string(aviso.WhatsAppBarberia.Where(char.IsDigit).ToArray());
        if (destino.Length < 8) return ResultadoEnvio.Descartar;

        var url = $"{_opciones.UrlBase}/{_opciones.ApiVersion}/{_opciones.PhoneNumberId}/messages";
        var cuerpo = new
        {
            messaging_product = "whatsapp",
            to = destino,
            type = "template",
            template = new
            {
                name = _opciones.Plantilla,
                language = new { code = _opciones.IdiomaPlantilla },
                components = new[]
                {
                    new
                    {
                        type = "body",
                        parameters = Variables(aviso).Select(v => new { type = "text", text = v }).ToArray(),
                    },
                },
            },
        };

        using var peticion = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(cuerpo) };
        peticion.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _opciones.Token);

        HttpResponseMessage respuesta;
        try
        {
            respuesta = await _http.SendAsync(peticion, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            _logger.LogWarning("No se pudo contactar a WhatsApp Cloud API: {Motivo}", ex.GetType().Name);
            return ResultadoEnvio.Reintentar;
        }

        using (respuesta)
        {
            if (respuesta.IsSuccessStatusCode) return ResultadoEnvio.Enviado;

            var (codigo, mensaje) = await LeerErrorAsync(respuesta, ct);
            // Ni el token ni el teléfono de nadie van al log: solo el estado y lo que dice Meta del error.
            _logger.LogWarning("WhatsApp Cloud API rechazó el aviso: HTTP {Estado}, código {Codigo}: {Mensaje}", (int)respuesta.StatusCode, codigo, mensaje);

            // 429 y 5xx son pasajeros; el resto (token vencido, plantilla inexistente, número inválido) no se arregla solo.
            return respuesta.StatusCode == HttpStatusCode.TooManyRequests || (int)respuesta.StatusCode >= 500
                ? ResultadoEnvio.Reintentar
                : ResultadoEnvio.Descartar;
        }
    }

    internal static string[] Variables(AvisoReserva a) =>
    [
        Limpiar(a.NombreBarberia), Limpiar(a.Cliente), Limpiar(a.TelefonoCliente), Limpiar(a.Servicio),
        Limpiar(a.Barbero), FormatearFecha(a.Fecha), Limpiar(a.Hora),
    ];

    private static string FormatearFecha(string fecha) =>
        DateOnly.TryParseExact(fecha, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)
            : Limpiar(fecha);

    /// <summary>Meta rechaza variables vacías, con saltos de línea, tabulaciones o más de 4 espacios seguidos.</summary>
    private static string Limpiar(string valor)
    {
        var s = Regex.Replace(valor ?? string.Empty, @"\s+", " ").Trim();
        if (s.Length > 200) s = s[..200];
        return s.Length == 0 ? "-" : s;
    }

    private static async Task<(string Codigo, string Mensaje)> LeerErrorAsync(HttpResponseMessage r, CancellationToken ct)
    {
        try
        {
            using var doc = await JsonDocument.ParseAsync(await r.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var e = doc.RootElement.GetProperty("error");
            var codigo = e.TryGetProperty("code", out var c) ? c.ToString() : "?";
            var mensaje = e.TryGetProperty("message", out var m) ? m.GetString() ?? "" : "";
            return (codigo, mensaje.Length > 300 ? mensaje[..300] : mensaje);
        }
        catch
        {
            return ("?", "(sin detalle)");
        }
    }
}
