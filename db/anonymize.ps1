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

    A vehicle with "skip": true is left out of the demo; its rows can still feed a derived vehicle.
    Each "derived" vehicle is generated from a source vehicle's log: fill-up dates follow milesPerYear,
    gallons are 50-95% of the tank, and each tank's MPG follows the source's MPG relative to its median,
    scaled to mpg and kept inside rangeMiles for a full tank. Price and station come from the source
    fill-up nearest in date. The same seed gives the same rows on every run.

    Config example (db/raw/anonymize.json):
    {
      "dayShift": -38,
      "seed": 20261217,
      "vehicles": {
        "2019 Honda NC750X": { "name": "2019 Honda NC750X", "type": "motorcycle" },
        "2010 Honda Insight": { "skip": true }
      },
      "derived": [
        { "name": "2019 Toyota RAV4 LE AWD", "type": "car", "from": "2010 Honda Insight", "mpg": 25,
          "tankGallons": 15.9, "rangeMiles": [350, 490], "milesPerYear": 15000, "startOdometer": 70000 }
      ]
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

$invariant = [cultureinfo]::InvariantCulture
$derived = @($config.derived ?? @())
$names = @{}
foreach ($key in $vehicles.Keys) {
    if (-not $vehicles[$key].skip) {
        $names[$key] = $vehicles[$key].name
    }
}

function Get-Between([System.Random]$Random, [double]$Min, [double]$Max) {
    $Min + ($Max - $Min) * $Random.NextDouble()
}

function Get-Nearest([object[]]$Source, [datetime]$Date) {
    $Source | Sort-Object { [math]::Abs(($_.Date - $Date).TotalDays) } | Select-Object -First 1
}

$generated = for ($index = 0; $index -lt $derived.Count; $index++) {
    $spec = $derived[$index]
    $source = @($rows | Where-Object Vehicle -eq $spec.from | ForEach-Object {
            $economy = 0.0
            [pscustomobject]@{
                Row     = $_
                Date    = [datetime]$_.'Date (UTC)'
                Economy = if ([double]::TryParse($_.'Fuel Economy', [System.Globalization.NumberStyles]::Float, $invariant, [ref]$economy)) { $economy } else { $null }
            }
        } | Sort-Object Date)
    if ($source.Count -eq 0) {
        throw "Derived vehicle $($spec.name) needs rows for $($spec.from)."
    }

    $economies = @($source.Economy | Where-Object { $null -ne $_ } | Sort-Object)
    $median = $economies[[int][math]::Floor($economies.Count / 2)]
    $tank = [double]$spec.tankGallons
    $minMpg = [double]$spec.rangeMiles[0] / $tank
    $maxMpg = [double]$spec.rangeMiles[1] / $tank
    $milesPerDay = [double]$spec.milesPerYear / 365.25
    $random = [System.Random]::new([int]$config.seed + $index)
    $names[$spec.name] = $spec.name

    $date = $source[0].Date.AddDays($random.Next(0, 7))
    $odometer = [int]$spec.startOdometer
    $miles = 0
    $gallons = [math]::Round($tank * (Get-Between $random 0.5 0.95), 3)
    while ($date -le $source[-1].Date) {
        $near = Get-Nearest $source $date
        $price = [math]::Round([double]$near.Row.'Unit Price' + (Get-Between $random -0.06 0.06), 2)
        $values = [ordered]@{}
        foreach ($column in $columns) {
            $values[$column] = $near.Row.$column
        }

        $values['Vehicle'] = $spec.name
        $values['Quantity'] = $gallons.ToString('0.000', $invariant)
        $values['Unit'] = 'gallons'
        $values['Unit Price'] = $price.ToString('0.00', $invariant)
        $values['Total Cost'] = [math]::Round($gallons * $price, 2, [MidpointRounding]::AwayFromZero).ToString('0.00', $invariant)
        $values['Odometer'] = $odometer.ToString($invariant)
        $values['Fillup'] = 'Yes'
        $values['Notes'] = ''
        if ($miles -eq 0) {
            $values['Fuel Economy'] = 'missingPrevious'
            $values['Fuel Economy Unit'] = ''
        }
        else {
            $values['Fuel Economy'] = [math]::Round($miles / $gallons, 1, [MidpointRounding]::AwayFromZero).ToString('0.0', $invariant)
            $values['Fuel Economy Unit'] = 'MPG'
        }

        $values['Date (UTC)'] = $date.ToString('yyyy-MM-dd 00:00:00')
        [pscustomobject]$values

        $gallons = [math]::Round($tank * (Get-Between $random 0.5 0.95), 3)
        $ratio = if ($null -ne $near.Economy) { $near.Economy / $median } else { 1.0 }
        $mpg = [math]::Min($maxMpg, [math]::Max($minMpg, [double]$spec.mpg * $ratio * (Get-Between $random 0.96 1.04)))
        $miles = [int][math]::Round($gallons * $mpg)
        $odometer += $miles
        $date = $date.AddDays([math]::Max(1, [math]::Round($miles / $milesPerDay * (Get-Between $random 0.75 1.25))))
    }
}

$rows = @($rows | Where-Object { $names.ContainsKey($_.Vehicle) }) + @($generated)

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
    $values['Vehicle'] = $names[$row.Vehicle]
    $values['Notes'] = ''
    [pscustomobject]$values
}

New-Item -ItemType Directory -Force -Path $OutputPath | Out-Null
[array]::Reverse($output)
$output | Export-Csv -Path (Join-Path $OutputPath 'demo-fillups.csv') -NoTypeInformation -Encoding utf8NoBOM

$manifest = [ordered]@{
    vehicles = @(@($vehicles.Values | Where-Object { -not $_.skip }) + $derived | Sort-Object { $_.name } | ForEach-Object { [ordered]@{ name = $_.name; type = $_.type } })
}
$manifest | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $OutputPath 'demo.json') -Encoding utf8NoBOM

Write-Host "Wrote $($output.Count) rows for $($manifest.vehicles.Count) vehicles and $($stationIds.Count) stations to $OutputPath."
foreach ($group in $output | Group-Object Vehicle) {
    $fillups = @($group.Group | Sort-Object { [int]$_.Odometer })
    $days = ([datetime]$fillups[-1].'Date (UTC)' - [datetime]$fillups[0].'Date (UTC)').TotalDays
    $miles = [int]$fillups[-1].Odometer - [int]$fillups[0].Odometer
    $gallons = ($fillups | Select-Object -Skip 1 | Measure-Object { [double]$_.Quantity } -Sum).Sum
    $perYear = if ($days -gt 0) { $miles / $days * 365.25 } else { 0 }
    $average = if ($gallons -gt 0) { $miles / $gallons } else { 0 }
    Write-Host ('  {0}: {1} fill-ups, {2:N0} mi/yr, {3:N1} MPG' -f $group.Name, $fillups.Count, $perYear, $average)
}
