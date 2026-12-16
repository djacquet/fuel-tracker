using Microsoft.AspNetCore.Authorization;

namespace FuelTracker.Api.Auth;

/// <summary>Anonymous callers must send a valid demo pass. Signed-in callers don't need one.</summary>
public sealed class DemoPassRequirement : IAuthorizationRequirement;

public sealed class DemoPassHandler(DemoPasses demoPasses, IHttpContextAccessor httpContextAccessor)
    : AuthorizationHandler<DemoPassRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, DemoPassRequirement requirement)
    {
        if (Caller.TryFrom(context.User, out Caller? caller)
            && (!caller.IsAnonymous
                || demoPasses.IsValid(caller.Uid, httpContextAccessor.HttpContext?.Request.Headers[DemoPasses.HeaderName])))
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}
