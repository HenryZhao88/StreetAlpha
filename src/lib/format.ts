export const NO_DATA = 'No data available';

export const num = (v: number | null | undefined) =>
  v === null || v === undefined ? NO_DATA : v.toLocaleString('en-US');

export const money = (v: number | null | undefined) =>
  v === null || v === undefined ? NO_DATA : `$${Math.round(v).toLocaleString('en-US')}`;

export const sqft = (v: number | null | undefined) =>
  v === null || v === undefined ? NO_DATA : `${v.toLocaleString('en-US')} sq ft`;

export function shortDate(iso: string | null | undefined) {
  if (!iso) return NO_DATA;
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
