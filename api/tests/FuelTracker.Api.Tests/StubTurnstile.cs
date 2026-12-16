using System.Net;
using System.Text;

namespace FuelTracker.Api.Tests;

/// <summary>Stands in for Cloudflare's siteverify endpoint and records the form it was sent.</summary>
public sealed class StubTurnstile : HttpMessageHandler
{
    public const string Passed = """{ "success": true, "error-codes": [] }""";

    public string Body { get; set; } = Passed;

    public Exception? Exception { get; set; }

    public string? LastForm { get; private set; }

    public Uri? LastUrl { get; private set; }

    public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        LastForm = request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken);
        LastUrl = request.RequestUri;
        if (Exception is not null)
        {
            throw Exception;
        }

        return new HttpResponseMessage(Status) { Content = new StringContent(Body, Encoding.UTF8, "application/json") };
    }
}
