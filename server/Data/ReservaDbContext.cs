using System.Reflection;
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
    public DbSet<Invitacion> Invitaciones => Set<Invitacion>();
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

        modelBuilder.Entity<Invitacion>(e =>
        {
            e.Property(i => i.TokenHash).HasMaxLength(64).IsRequired();
            e.HasIndex(i => i.TokenHash).IsUnique();
            e.HasIndex(i => i.UsuarioId);
            e.HasOne(i => i.Usuario).WithMany().HasForeignKey(i => i.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Barbero>(e =>
        {
            e.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
            e.Property(x => x.Especialidad).HasMaxLength(100);
            e.HasIndex(x => x.BarberiaId);
        });

        modelBuilder.Entity<Servicio>(e =>
        {
            e.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
            e.Property(x => x.Precio).HasMaxLength(30);
            e.Property(x => x.Duracion).HasMaxLength(30);
            e.HasIndex(x => x.BarberiaId);
        });

        modelBuilder.Entity<Horario>(e =>
        {
            e.Property(x => x.Hora).HasMaxLength(5).IsRequired();
            e.HasIndex(x => new { x.BarberiaId, x.Hora }).IsUnique();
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
        });

        // Toda entidad que implemente ITenantEntity queda aislada por barbería sin tener que acordarse de configurarla:
        // se descubre por su tipo, así una entidad nueva no puede quedar sin filtro por olvido.
        var tiposDeTenant = modelBuilder.Model.GetEntityTypes()
            .Select(t => t.ClrType)
            .Where(t => typeof(ITenantEntity).IsAssignableFrom(t))
            .ToList();
        var configurar = typeof(ReservaDbContext).GetMethod(nameof(AislarPorTenant), BindingFlags.NonPublic | BindingFlags.Instance)!;
        foreach (var tipo in tiposDeTenant)
            configurar.MakeGenericMethod(tipo).Invoke(this, new object[] { modelBuilder });
    }

    /// <summary>Filtro global por tenant y relación con su barbería (si se borra la barbería, se borran sus datos).</summary>
    private void AislarPorTenant<T>(ModelBuilder modelBuilder) where T : class, ITenantEntity
    {
        modelBuilder.Entity<T>(e =>
        {
            e.HasQueryFilter(x => x.BarberiaId == TenantId);
            e.HasOne<Barberia>().WithMany().HasForeignKey(x => x.BarberiaId).OnDelete(DeleteBehavior.Cascade);
        });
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
