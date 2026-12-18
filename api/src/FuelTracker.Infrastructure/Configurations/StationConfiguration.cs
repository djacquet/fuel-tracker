using FuelTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FuelTracker.Infrastructure.Configurations;

internal sealed class StationConfiguration : IEntityTypeConfiguration<Station>
{
    public void Configure(EntityTypeBuilder<Station> builder)
    {
        builder.Property(s => s.GasBuddyStationId).HasColumnName("gasbuddy_station_id");
        builder.Property(s => s.Lat).HasPrecision(9, 6);
        builder.Property(s => s.Lng).HasPrecision(9, 6);

        builder.HasOne<User>().WithMany().HasForeignKey(s => s.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(s => new { s.UserId, s.GasBuddyStationId }).IsUnique();
        builder.HasOne<Station>().WithMany().HasForeignKey(s => s.MergedIntoId).OnDelete(DeleteBehavior.NoAction);
    }
}
