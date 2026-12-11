using FuelTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FuelTracker.Infrastructure.Configurations;

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.Property(u => u.Units).HasDefaultValue("us");
        builder.Property(u => u.CreatedAt).HasDefaultValueSql("now()");

        builder.HasData(new User
        {
            Id = User.DemoUserId,
            DisplayName = "Demo garage",
            IsDemo = true,
            CreatedAt = new DateTimeOffset(2026, 12, 11, 0, 0, 0, TimeSpan.Zero),
        });
    }
}
