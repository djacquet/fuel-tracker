import type { JSX } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import type { Kpis } from '@/dashboard/metrics';
import { toCostPerDistance, toEconomy, toVolume, type Units } from '@/lib/units';

const dollars = new Intl.NumberFormat('en-US', { currency: 'USD', style: 'currency' });
const wholeDollars = new Intl.NumberFormat('en-US', { currency: 'USD', maximumFractionDigits: 0, style: 'currency' });
const dollarsPerDistance = new Intl.NumberFormat('en-US', {
  currency: 'USD',
  maximumFractionDigits: 3,
  minimumFractionDigits: 3,
  style: 'currency',
});
const oneDecimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

interface KpiTilesProps {
  kpis: Kpis;
  units: Units;
}

export function KpiTiles({ kpis, units }: KpiTilesProps): JSX.Element {
  const isUs = units === 'us';
  const tiles = [
    { label: 'Total spent', value: (kpis.totalCost < 1000 ? dollars : wholeDollars).format(kpis.totalCost) },
    { label: isUs ? 'Gallons' : 'Liters', value: oneDecimal.format(toVolume(kpis.gallons, units)) },
    {
      label: isUs ? 'Average MPG' : 'Average L/100 km',
      value: kpis.averageMpg === null ? null : oneDecimal.format(toEconomy(kpis.averageMpg, units)),
    },
    {
      label: isUs ? 'Cost per mile' : 'Cost per km',
      value: kpis.costPerMile === null ? null : dollarsPerDistance.format(toCostPerDistance(kpis.costPerMile, units)),
    },
  ];

  return (
    <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {tiles.map(({ label, value }) => (
        <Card key={label}>
          <CardContent>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {value ?? (
                <>
                  <span aria-hidden>—</span>
                  <span className="sr-only">Not enough data</span>
                </>
              )}
            </dd>
          </CardContent>
        </Card>
      ))}
    </dl>
  );
}
