namespace ReservaBackend.Tenancy;

/// <summary>Barbería sobre la que opera la petición actual (scoped por request).</summary>
public interface ITenantContext
{
    int? BarberiaId { get; }
    void Set(int barberiaId);
}

public class TenantContext : ITenantContext
{
    public int? BarberiaId { get; private set; }

    public void Set(int barberiaId) => BarberiaId = barberiaId;
}
