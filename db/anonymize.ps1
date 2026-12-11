#Requires -Version 7
<#
.SYNOPSIS
    Turns raw GasBuddy exports into the anonymized demo garage in db/demo.

.DESCRIPTION
    Reads every *.csv in -InputPath and the private settings in -ConfigPath (both stay out of git
    under db/raw), then writes db/demo/demo-fillups.csv and db/demo/demo.json. It:
      - shifts every date by dayShift days,
      - renames each vehicle and sets its type (every vehicle must be listed in the config),
      - replaces station links with made-up ids, numbering stations that share a brand ("Maverik #2"),
      - blanks addresses, cities and notes.
    Prices, gallons, odometers and fuel economy are kept, so the charts tell the real story.

    Config example (db/raw/anonymize.json):
    {
      "dayShift": -38,
      "vehicles": {
        "2019 Honda NC750X": { "name": "2019 Honda NC750X", "type": "motorcycle" }
      }
    }

.EXAMPLE
    ./db/anonymize.ps1
    cd api; dotnet run --project src/FuelTracker.Api -- seed-demo
#>
param(
    [string]$InputPath = (Join-Path $PSScriptRoot 'raw'),
    [string]$ConfigPath = (Join-Path $PSScriptRoot 'raw/anonymize.json'),
    [string]$OutputPath = (Join-Path $PSScriptRoot 'demo')
)

$ErrorActionPreference = 'Stop'

$config = Get-Content $ConfigPath -Raw | ConvertFrom-Json -AsHashtable
$dayShift = [int]$config.dayShift
$vehicles = $config.vehicles

$files = @(Get-ChildItem -Path $InputPath -Filter '*.csv' -File)
if ($files.Count -eq 0) {
    throw "No CSV files in $InputPath."
}

$rows = @($files | ForEach-Object { Import-Csv -Path $_.FullName })
$columns = @($rows[0].PSObject.Properties.Name)

$unknown = @($rows.Vehicle | Sort-Object -Unique | Where-Object { -not $vehicles.ContainsKey($_) })
if ($unknown.Count -gt 0) {
    throw "Add these vehicles to ${ConfigPath}: $($unknown -join ', ')"
}

$rows = @($rows | Sort-Object -Property @{ Expression = { [datetime]$_.'Date (UTC)' } }, @{ Expression = { [decimal]$_.Odometer } })

$stationIds = @{}
$brandCounts = @{}
$stationNames = @{}
$nextStationId = 900001

$output = foreach ($row in $rows) {
    $realKey = if ($row.'Station Link') { $row.'Station Link' } else { "$($row.Location)|$($row.Address)|$($row.City)" }
    if (-not $stationIds.ContainsKey($realKey)) {
        $stationIds[$realKey] = $nextStationId++
        $brandCounts[$row.Location] = 1 + ($brandCounts[$row.Location] ?? 0)
        $stationNames[$realKey] = if ($brandCounts[$row.Location] -eq 1) { $row.Location } else { "$($row.Location) #$($brandCounts[$row.Location])" }
    }

    $shifted = ([datetime]$row.'Date (UTC)').AddDays($dayShift)
    $values = [ordered]@{}
    foreach ($column in $columns) {
        $values[$column] = $row.$column
    }

    $values['Date (UTC)'] = $shifted.ToString('yyyy-MM-dd 00:00:00')
    $values['Location'] = $stationNames[$realKey]
    $values['Station Link'] = "https://www.gasbuddy.com/station/$($stationIds[$realKey])"
    $values['Address'] = ''
    $values['City'] = ''
    $values['Vehicle'] = $vehicles[$row.Vehicle].name
    $values['Notes'] = ''
    [pscustomobject]$values
}

New-Item -ItemType Directory -Force -Path $OutputPath | Out-Null
[array]::Reverse($output)
$output | Export-Csv -Path (Join-Path $OutputPath 'demo-fillups.csv') -NoTypeInformation -Encoding utf8NoBOM

$manifest = [ordered]@{
    vehicles = @($vehicles.Values | Sort-Object { $_.name } | ForEach-Object { [ordered]@{ name = $_.name; type = $_.type } })
}
$manifest | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $OutputPath 'demo.json') -Encoding utf8NoBOM

Write-Host "Wrote $($output.Count) rows for $($manifest.vehicles.Count) vehicles and $($stationIds.Count) stations to $OutputPath."
