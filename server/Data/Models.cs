namespace ReservaBackend.Data;

/// <summary>Entidad que pertenece a una barbería (tenant). El contexto la filtra y la rellena automáticamente.</summary>
public interface ITenantEntity
{
    int BarberiaId { get; set; }
}

public static class Roles
{
    public const string Admin = "admin";
    public const string SuperAdmin = "superadmin";
}

/// <summary>Una barbería cliente del SaaS (tenant).</summary>
public class Barberia
{
    public int Id { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Nombre { get; set; } = string.Empty;
    public string WhatsApp { get; set; } = string.Empty;
    public string Prefijo { get; set; } = "598";
    public int Capacidad { get; set; } = 1;
    public bool Activa { get; set; } = true;
    public DateTime FechaCreacion { get; set; }
}

public class Usuario
{
    public int Id { get; set; }
    public string Email { get; set; } = string.Empty;
    /// <summary>Null mientras el usuario no eligió su contraseña (invitación pendiente): no puede iniciar sesión.</summary>
    public string? PasswordHash { get; set; }
    public string Rol { get; set; } = Roles.Admin;
    /// <summary>Null para el superadmin de la plataforma.</summary>
    public int? BarberiaId { get; set; }
    public Barberia? Barberia { get; set; }
}

/// <summary>
/// Enlace de un solo uso para que un usuario elija su contraseña. Solo se guarda el hash (SHA-256) del código,
/// así que ni con acceso a la base se puede reconstruir el enlace.
/// </summary>
public class Invitacion
{
    public int Id { get; set; }
    public int UsuarioId { get; set; }
    public Usuario? Usuario { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public DateTime CreadaEn { get; set; }
    public DateTime ExpiraEn { get; set; }
    /// <summary>Cuándo se aceptó, o se anuló al generar otra. Con valor, el enlace ya no sirve.</summary>
    public DateTime? ConsumidaEn { get; set; }
}

public class Barbero : ITenantEntity
{
    public int Id { get; set; }
    public int BarberiaId { get; set; }
    public string Nombre { get; set; } = string.Empty;
    public string Especialidad { get; set; } = string.Empty;
}

public class Servicio : ITenantEntity
{
    public int Id { get; set; }
    public int BarberiaId { get; set; }
    public string Nombre { get; set; } = string.Empty;
    public string Precio { get; set; } = string.Empty;
    public string Duracion { get; set; } = string.Empty;
}

public class Horario : ITenantEntity
{
    public int Id { get; set; }
    public int BarberiaId { get; set; }
    public string Hora { get; set; } = string.Empty;
}

public class Reserva : ITenantEntity
{
    public int Id { get; set; }
    public int BarberiaId { get; set; }
    public string Nombre { get; set; } = string.Empty;
    public string Telefono { get; set; } = string.Empty;
    public string Servicio { get; set; } = string.Empty;
    public string Barbero { get; set; } = string.Empty;
    public string Fecha { get; set; } = string.Empty;
    public string Hora { get; set; } = string.Empty;
    public DateTime FechaRegistro { get; set; }
}
