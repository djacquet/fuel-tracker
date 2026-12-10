using Microsoft.EntityFrameworkCore;

namespace FuelTracker.Infrastructure;

public class FuelTrackerDbContext(DbContextOptions<FuelTrackerDbContext> options) : DbContext(options);
