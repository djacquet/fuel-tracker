using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FuelTracker.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddStationMergedInto : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "merged_into_id",
                table: "stations",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_stations_merged_into_id",
                table: "stations",
                column: "merged_into_id");

            migrationBuilder.AddForeignKey(
                name: "fk_stations_stations_merged_into_id",
                table: "stations",
                column: "merged_into_id",
                principalTable: "stations",
                principalColumn: "id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_stations_stations_merged_into_id",
                table: "stations");

            migrationBuilder.DropIndex(
                name: "ix_stations_merged_into_id",
                table: "stations");

            migrationBuilder.DropColumn(
                name: "merged_into_id",
                table: "stations");
        }
    }
}
