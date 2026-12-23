using FuelTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FuelTracker.Infrastructure;

public class FuelTrackerDbContext(DbContextOptions<FuelTrackerDbContext> options) : DbContext(options)
{
    public DbSet<AgentRun> AgentRuns => Set<AgentRun>();

    public DbSet<Fillup> Fillups => Set<Fillup>();

    public DbSet<Station> Stations => Set<Station>();

    public DbSet<User> Users => Set<User>();

    public DbSet<Vehicle> Vehicles => Set<Vehicle>();

    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(FuelTrackerDbContext).Assembly);
}
