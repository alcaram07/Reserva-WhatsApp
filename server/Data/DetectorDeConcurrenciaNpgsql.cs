using Npgsql;
using ReservaBackend.Reservas;

namespace ReservaBackend.Data;

/// <summary>Detalle de PostgreSQL aislado de las reglas de negocio: 40001 = serialization_failure, 40P01 = deadlock_detected.</summary>
public class DetectorDeConcurrenciaNpgsql : IDetectorDeConcurrencia
{
    public bool EsConflicto(Exception ex) =>
        ex is PostgresException { SqlState: "40001" or "40P01" } ||
        ex.InnerException is PostgresException { SqlState: "40001" or "40P01" };
}
