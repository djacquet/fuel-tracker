using FuelTracker.Api.Auth;
using Microsoft.Extensions.Options;

namespace FuelTracker.Api.Tests;

public class DemoPassesTests
{
    private static readonly DateTimeOffset Now = new(2026, 1, 2, 3, 4, 5, TimeSpan.Zero);

    private readonly FixedTime _time = new() { Now = Now };

    [Fact]
    public void A_pass_works_for_its_uid_until_it_expires()
    {
        DemoPasses passes = Create(1);
        DemoPass pass = passes.Issue("uid-1");

        Assert.Equal(Now + DemoPasses.Lifetime, pass.ExpiresAt);
        Assert.True(passes.IsValid("uid-1", pass.Pass));

        _time.Now = pass.ExpiresAt.AddSeconds(-1);
        Assert.True(passes.IsValid("uid-1", pass.Pass));

        _time.Now = pass.ExpiresAt;
        Assert.False(passes.IsValid("uid-1", pass.Pass));
    }

    [Fact]
    public void A_pass_does_not_work_for_another_uid_or_key()
    {
        string pass = Create(1).Issue("uid-1").Pass;

        Assert.False(Create(1).IsValid("uid-2", pass));
        Assert.False(Create(2).IsValid("uid-1", pass));
    }

    [Fact]
    public void The_expiry_cannot_be_extended()
    {
        DemoPasses passes = Create(1);
        DemoPass pass = passes.Issue("uid-1");
        string signature = pass.Pass.Split('.')[1];

        Assert.False(passes.IsValid("uid-1", $"{pass.ExpiresAt.AddDays(1).ToUnixTimeSeconds()}.{signature}"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(".")]
    [InlineData("abc.def")]
    [InlineData("-1.00")]
    [InlineData("99999999999")]
    [InlineData("99999999999.")]
    [InlineData("99999999999999999999999.00")]
    public void Malformed_passes_are_rejected(string? pass) =>
        Assert.False(Create(1).IsValid("uid-1", pass));

    [Theory]
    [InlineData(0, false)]
    [InlineData(31, false)]
    [InlineData(32, true)]
    public void Signing_keys_need_32_bytes(int bytes, bool expected) =>
        Assert.Equal(expected, DemoPassOptions.IsValidKey(Convert.ToBase64String(new byte[bytes])));

    [Fact]
    public void Signing_keys_must_be_base64() =>
        Assert.False(DemoPassOptions.IsValidKey(new string('!', 64)));

    private DemoPasses Create(byte keyByte)
    {
        byte[] key = new byte[DemoPassOptions.MinKeyBytes];
        Array.Fill(key, keyByte);
        return new DemoPasses(Options.Create(new DemoPassOptions { SigningKey = Convert.ToBase64String(key) }), _time);
    }

    private sealed class FixedTime : TimeProvider
    {
        public DateTimeOffset Now { get; set; }

        public override DateTimeOffset GetUtcNow() => Now;
    }
}
