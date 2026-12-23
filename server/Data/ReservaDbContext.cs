using Microsoft.EntityFrameworkCore;
using ReservaBackend.Tenancy;

namespace ReservaBackend.Data;

public class ReservaDbContext : DbContext
{
    private readonly ITenantContext _tenant;

    public ReservaDbContext(DbContextOptions<ReservaDbContext> options, ITenantContext tenant) : base(options)
    {
        _tenant = tenant;
    }

    public DbSet<Barberia> Barberias => Set<Barberia>();
    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<Reserva> Reservas => Set<Reserva>();
    public DbSet<Servicio> Servicios => Set<Servicio>();
    public DbSet<Horario> Horarios => Set<Horario>();
    public DbSet<Barbero> Barberos => Set<Barbero>();

    // Si no hay tenant resuelto vale 0, que no coincide con ninguna barbería: el filtro falla "cerrado".
    private int TenantId => _tenant.BarberiaId ?? 0;

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Barberia>(e =>
        {
            e.Property(b => b.Slug).HasMaxLength(40).IsRequired();
            e.Property(b => b.Nombre).HasMaxLength(100).IsRequired();
            e.Property(b => b.WhatsApp).HasMaxLength(20);
            e.Property(b => b.Prefijo).HasMaxLength(5);
            e.HasIndex(b => b.Slug).IsUnique();
        });

        modelBuilder.Entity<Usuario>(e =>
        {
            e.Property(u => u.Email).HasMaxLength(200).IsRequired();
            e.Property(u => u.Rol).HasMaxLength(20).IsRequired();
            e.HasIndex(u => u.Email).IsUnique();
            e.HasOne(u => u.Barberia).WithMany().HasForeignKey(u => u.BarberiaId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Barbero>(e =>
        {
            e.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
            e.Property(x => x.Especialidad).HasMaxLength(100);
            e.HasIndex(x => x.BarberiaId);
            e.HasQueryFilter(x => x.BarberiaId == TenantId);
        });

        modelBuilder.Entity<Servicio>(e =>
        {
            e.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
            e.Property(x => x.Precio).HasMaxLength(30);
            e.Property(x => x.Duracion).HasMaxLength(30);
            e.HasIndex(x => x.BarberiaId);
            e.HasQueryFilter(x => x.BarberiaId == TenantId);
        });

        modelBuilder.Entity<Horario>(e =>
        {
            e.Property(x => x.Hora).HasMaxLength(5).IsRequired();
            e.HasIndex(x => new { x.BarberiaId, x.Hora }).IsUnique();
            e.HasQueryFilter(x => x.BarberiaId == TenantId);
        });

        modelBuilder.Entity<Reserva>(e =>
        {
            e.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
            e.Property(x => x.Telefono).HasMaxLength(30).IsRequired();
            e.Property(x => x.Servicio).HasMaxLength(100).IsRequired();
            e.Property(x => x.Barbero).HasMaxLength(100).IsRequired();
            e.Property(x => x.Fecha).HasMaxLength(10).IsRequired();
            e.Property(x => x.Hora).HasMaxLength(5).IsRequired();
            e.HasIndex(x => new { x.BarberiaId, x.Fecha, x.Hora });
            e.HasQueryFilter(x => x.BarberiaId == TenantId);
        });

        // Todas las entidades de tenant referencian a su barbería (si se borra la barbería, se borran sus datos).
        foreach (var tipo in new[] { typeof(Barbero), typeof(Servicio), typeof(Horario), typeof(Reserva) })
        {
            modelBuilder.Entity(tipo).HasOne(typeof(Barberia)).WithMany().HasForeignKey("BarberiaId").OnDelete(DeleteBehavior.Cascade);
        }
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        AsignarTenant();
        return base.SaveChangesAsync(cancellationToken);
    }

    public override int SaveChanges()
    {
        AsignarTenant();
        return base.SaveChanges();
    }

    /// <summary>Las entidades nuevas heredan el tenant de la petición; nunca el que mande el cliente.</summary>
    private void AsignarTenant()
    {
        foreach (var entry in ChangeTracker.Entries<ITenantEntity>())
        {
            if (entry.State != EntityState.Added) continue;

            // Un BarberiaId explícito solo lo usa código interno de confianza (alta de barbería, seeder).
            if (entry.Entity.BarberiaId != 0) continue;

            if (_tenant.BarberiaId is not int id)
                throw new InvalidOperationException("No hay una barbería resuelta para esta operación.");
            entry.Entity.BarberiaId = id;
        }
    }
}
