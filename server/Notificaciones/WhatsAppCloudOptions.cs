namespace ReservaBackend.Notificaciones;

/// <summary>
/// Configuración de la WhatsApp Cloud API de Meta (variables de entorno <c>WHATSAPP_*</c>).
/// Sin token o sin ID de número, los avisos automáticos quedan apagados.
/// </summary>
public class WhatsAppCloudOptions
{
    public string? Token { get; set; }
    public string? PhoneNumberId { get; set; }
    /// <summary>Nombre de la plantilla aprobada en Meta. Debe tener 7 variables, ver DOCUMENTACION_TECNICA.md.</summary>
    public string Plantilla { get; set; } = "nueva_reserva";
    public string IdiomaPlantilla { get; set; } = "es";
    public string ApiVersion { get; set; } = "v21.0";
    public string UrlBase { get; set; } = "https://graph.facebook.com";

    public bool Habilitado => !string.IsNullOrWhiteSpace(Token) && !string.IsNullOrWhiteSpace(PhoneNumberId);

    public static WhatsAppCloudOptions Leer(IConfiguration config)
    {
        var o = new WhatsAppCloudOptions
        {
            Token = config["WHATSAPP_TOKEN"],
            PhoneNumberId = config["WHATSAPP_PHONE_NUMBER_ID"],
        };
        if (!string.IsNullOrWhiteSpace(config["WHATSAPP_TEMPLATE"])) o.Plantilla = config["WHATSAPP_TEMPLATE"]!.Trim();
        if (!string.IsNullOrWhiteSpace(config["WHATSAPP_TEMPLATE_LANG"])) o.IdiomaPlantilla = config["WHATSAPP_TEMPLATE_LANG"]!.Trim();
        if (!string.IsNullOrWhiteSpace(config["WHATSAPP_API_VERSION"])) o.ApiVersion = config["WHATSAPP_API_VERSION"]!.Trim();
        if (!string.IsNullOrWhiteSpace(config["WHATSAPP_API_URL"])) o.UrlBase = config["WHATSAPP_API_URL"]!.Trim().TrimEnd('/');
        return o;
    }
}
