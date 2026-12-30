using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using ReservaBackend.Auth;
using ReservaBackend.Data;

namespace ReservaBackend.Tenancy;

/// <summary>Rutas públicas <c>api/b/{slug}/...</c>: el tenant sale del slug de la URL.</summary>
public class TenantPorSlugFilter : IAsyncActionFilter
{
    private readonly ReservaDbContext _db;
    private readonly ITenantContextSetter _tenant;

    public TenantPorSlugFilter(ReservaDbContext db, ITenantContextSetter tenant)
    {
        _db = db;
        _tenant = tenant;
    }

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var slug = (context.RouteData.Values["slug"] as string)?.Trim().ToLowerInvariant();
        var id = string.IsNullOrEmpty(slug)
            ? null
            : await _db.Barberias.Where(b => b.Slug == slug && b.Activa).Select(b => (int?)b.Id).FirstOrDefaultAsync();

        if (id is null)
        {
            context.Result = new NotFoundObjectResult(new { error = "Barbería no encontrada." });
            return;
        }

        _tenant.Set(id.Value);
        await next();
    }
}

/// <summary>Rutas de administración <c>api/admin/...</c>: el tenant sale SIEMPRE del JWT, nunca de lo que mande el cliente.</summary>
public class TenantPorClaimFilter : IAsyncActionFilter
{
    private readonly ReservaDbContext _db;
    private readonly ITenantContextSetter _tenant;

    public TenantPorClaimFilter(ReservaDbContext db, ITenantContextSetter tenant)
    {
        _db = db;
        _tenant = tenant;
    }

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var claim = context.HttpContext.User.FindFirst(TokenService.ClaimBarberiaId)?.Value;
        if (!int.TryParse(claim, out var id) || !await _db.Barberias.AnyAsync(b => b.Id == id && b.Activa))
        {
            // Sin tenant en el token, o barbería desactivada/borrada tras emitirse el token.
            context.Result = new ForbidResult();
            return;
        }

        _tenant.Set(id);
        await next();
    }
}
