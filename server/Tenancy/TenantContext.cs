namespace ReservaBackend.Tenancy;

/// <summary>Barbería sobre la que opera la petición actual (solo lectura). Es lo que ven el DbContext y los controladores.</summary>
public interface ITenantContext
{
    int? BarberiaId { get; }
}

/// <summary>Fija la barbería de la petición. Solo lo usan los filtros que resuelven el tenant (por slug o por token).</summary>
public interface ITenantContextSetter
{
    /// <summary>Se puede repetir con la misma barbería, pero no cambiarla a mitad de la petición.</summary>
    void Set(int barberiaId);
}

public class TenantContext : ITenantContext, ITenantContextSetter
{
    public int? BarberiaId { get; private set; }

    public void Set(int barberiaId)
    {
        if (BarberiaId is int actual && actual != barberiaId)
            throw new InvalidOperationException("La barbería de la petición ya fue resuelta y no se puede cambiar.");
        BarberiaId = barberiaId;
    }
}
