using FuelTracker.Domain.Entities;

namespace FuelTracker.Api.Auth;

/// <summary>The current request's caller, and the user id whose rows it may read: anonymous callers read the demo garage.</summary>
public sealed class CallerContext(IHttpContextAccessor httpContextAccessor)
{
    private Caller? _caller;

    public Caller Caller => _caller ??= Caller.From(
        httpContextAccessor.HttpContext?.User ?? throw new InvalidOperationException("There is no current request."));

    public string UserId => Caller.IsAnonymous ? User.DemoUserId : Caller.Uid;
}
