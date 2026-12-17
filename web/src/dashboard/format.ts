const dollars = new Intl.NumberFormat('en-US', { currency: 'USD', style: 'currency' });
const wholeDollars = new Intl.NumberFormat('en-US', { currency: 'USD', maximumFractionDigits: 0, style: 'currency' });
const oneDecimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const upToOneDecimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, style: 'percent' });
const longDate = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' });
const monthTick = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC', year: '2-digit' });
const yearTick = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric' });

export function formatDollars(value: number): string {
  return dollars.format(value);
}

/** Cents under $1,000, whole dollars above. */
export function formatAmount(value: number): string {
  return (value < 1000 ? dollars : wholeDollars).format(value);
}

/** One style for a whole list: cents when every value is under $1,000, whole dollars otherwise. */
export function amountFormatter(values: number[]): (value: number) => string {
  return values.every((value) => value < 1000) ? formatDollars : (value): string => wholeDollars.format(value);
}

/** An axis tick: up to one decimal, none when it's whole. */
export function formatTickValue(value: number): string {
  return upToOneDecimal.format(value);
}

export function formatOneDecimal(value: number): string {
  return oneDecimal.format(value);
}

export function formatShare(value: number): string {
  return percent.format(value);
}

export function formatDate(time: number): string {
  return longDate.format(time);
}

/** "Jan 24" between years, "2024" when ticks are a year or more apart. */
export function formatTick(time: number, stepMonths: number): string {
  return (stepMonths >= 12 ? yearTick : monthTick).format(time);
}
