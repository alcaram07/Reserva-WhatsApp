using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using ReservaBackend.Tenancy;

namespace ReservaBackend.Data;

/// <summary>
/// Usada solo por <c>dotnet ef</c>. Las migraciones se generan SIEMPRE contra PostgreSQL (producción);
/// en local, SQLite aplica las mismas migraciones (ignora las anotaciones propias de Npgsql).
/// </summary>
public class DesignTimeFactory : IDesignTimeDbContextFactory<ReservaDbContext>
{
    public ReservaDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<ReservaDbContext>()
            .UseNpgsql("Host=localhost;Database=design_time_only;Username=x;Password=x")
            .Options;
        return new ReservaDbContext(options, new TenantContext());
    }
}
