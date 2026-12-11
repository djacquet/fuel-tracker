using FuelTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FuelTracker.Infrastructure.Configurations;

internal sealed class FillupConfiguration : IEntityTypeConfiguration<Fillup>
{
    public void Configure(EntityTypeBuilder<Fillup> builder)
    {
        builder.Property(f => f.Gallons).HasPrecision(10, 3);
        builder.Property(f => f.PricePerGallon).HasPrecision(6, 2);
        builder.Property(f => f.TotalCost).HasPrecision(10, 2);
        builder.Property(f => f.GasBuddyMpg).HasColumnName("gasbuddy_mpg").HasPrecision(6, 2);
        builder.Property(f => f.Mpg).HasPrecision(6, 2);
        builder.Property(f => f.CostPerMile).HasPrecision(8, 4);

        builder.HasOne(f => f.Vehicle).WithMany().HasForeignKey(f => f.VehicleId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(f => f.Station).WithMany().HasForeignKey(f => f.StationId).OnDelete(DeleteBehavior.Restrict);

        // Also serves the (vehicle_id, date) lookups the design calls for.
        builder.HasIndex(f => new { f.VehicleId, f.Date, f.Odometer }).IsUnique();
    }
}
