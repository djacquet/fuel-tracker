using FuelTracker.Infrastructure.Realtime;

namespace FuelTracker.Infrastructure.Tests;

/// <summary>Against the examples AWS publishes for Signature Version 4.</summary>
public class AwsSigV4Tests
{
    private const string EmptyBodyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    private static readonly AwsCredentials Example = new("AKIDEXAMPLE", "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY");
    private static readonly DateTimeOffset ExampleTime = new(2015, 8, 30, 12, 36, 0, TimeSpan.Zero);

    [Fact]
    public void Signs_the_get_vanilla_test_suite_request()
    {
        string authorization = AwsSigV4.Authorization(
            "GET",
            "/",
            "",
            new Dictionary<string, string> { ["Host"] = "example.amazonaws.com", ["X-Amz-Date"] = "20150830T123600Z" },
            EmptyBodyHash,
            "us-east-1",
            "service",
            Example,
            ExampleTime);

        Assert.Equal(
            "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, "
            + "Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31",
            authorization);
    }

    [Fact]
    public void Signs_the_iam_list_users_example()
    {
        string authorization = AwsSigV4.Authorization(
            "GET",
            "/",
            "Action=ListUsers&Version=2010-05-08",
            new Dictionary<string, string>
            {
                ["Content-Type"] = "application/x-www-form-urlencoded; charset=utf-8",
                ["Host"] = "iam.amazonaws.com",
                ["X-Amz-Date"] = "20150830T123600Z",
            },
            EmptyBodyHash,
            "us-east-1",
            "iam",
            Example,
            ExampleTime);

        Assert.Equal(
            "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/iam/aws4_request, SignedHeaders=content-type;host;x-amz-date, "
            + "Signature=5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7",
            authorization);
    }
}
