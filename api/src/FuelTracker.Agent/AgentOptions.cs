namespace FuelTracker.Agent;

public sealed class AgentOptions
{
    public const string Section = "Agent";

    /// <summary>Off when production has no Anthropic key: the endpoint then answers 503.</summary>
    public bool Enabled { get; set; } = true;

    public string Model { get; set; } = "claude-sonnet-5-5";

    public string DemoModel { get; set; } = "claude-haiku-5-5";

    /// <summary>low, medium or high.</summary>
    public string Effort { get; set; } = "low";

    public int MaxTokens { get; set; } = 4096;

    public int DemoMaxTokens { get; set; } = 2048;

    public int MaxToolCalls { get; set; } = 8;

    public int MaxCharts { get; set; } = 2;

    public int TimeoutSeconds { get; set; } = 30;

    /// <summary>Questions a signed-in uid may ask in any 24 hours.</summary>
    public int DailyQuestions { get; set; } = 20;

    /// <summary>Questions an anonymous uid may ask in any 24 hours, the lifetime of a demo pass.</summary>
    public int DemoQuestions { get; set; } = 10;

    /// <summary>Earlier question/answer pairs sent with each question.</summary>
    public int HistoryTurns { get; set; } = 6;

    public int MaxQuestionLength { get; set; } = 500;

    public int MaxAnswerLength { get; set; } = 4000;
}
