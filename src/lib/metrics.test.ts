import { describe, expect, it } from 'vitest';
import { computeMetrics, fitWeightsTotal, fitWeightsValid, primaryPer1000, primaryValue } from './metrics';
import { PROFILES } from './profiles';
import { applyFilters, sortRows } from './rows';
import type { Listing, Observation, WindowId } from './types';

const ALL_ON: Record<WindowId, boolean> = { am: true, pm: true, sat: true };
const EVEN: Record<WindowId, number> = { am: 1, pm: 1, sat: 1 };
const COFFEE_FIT = PROFILES.find((p) => p.id === 'coffee')!.fitWeights;

function observation(am: number | null, pm: number | null, md: number | null): Observation {
  const season = { id: '2026-may', label: 'May 2026', am, pm, md };
  return {
    id: '62',
    borough: 'Manhattan',
    street: 'Lexington Avenue',
    fromStreet: '50th Street',
    toStreet: '51st Street',
    lat: 40.7568,
    lon: -73.9721,
    pilot: true,
    seasons: [season, season, season, season],
    latest: season,
  };
}

function listing(over: Partial<Listing> = {}): Listing {
  return {
    id: 'TEST-01',
    observationId: '62',
    blockfront: 'Lexington Avenue between 50th and 51st Street',
    lat: 40.7568,
    lon: -73.9721,
    tract: '010000',
    tractsSpanned: ['010000'],
    addresses: ['560 Lexington Avenue'],
    storefronts: 1,
    vacantStorefronts: 0,
    status: 'Fully let',
    squareFeet: 1000,
    squareFeetBasis: 'Median registered storefront in this census tract',
    rent: { monthly: 10000, basis: 'Tract median', provenance: 'nyc-dof-storefront-registry' },
    ...over,
  };
}

const metrics = (
  obs: Observation | undefined,
  over: Partial<Listing> = {},
  fit: Record<WindowId, number> = COFFEE_FIT,
  weights = EVEN,
  enabled = ALL_ON,
) => computeMetrics(listing(over), obs, weights, enabled, fit);

describe('weekly opportunity', () => {
  it('uses 5 x AM + 5 x PM + 1 x Saturday', () => {
    const m = metrics(observation(1000, 2000, 3000));
    expect(m.relevantWeekly).toBe(5 * 1000 + 5 * 2000 + 1 * 3000);
  });

  it('applies the per window weights and the enabled toggles', () => {
    const m = metrics(
      observation(1000, 2000, 3000),
      {},
      COFFEE_FIT,
      { am: 1, pm: 0.3, sat: 0.5 },
      { am: true, pm: true, sat: false },
    );
    expect(m.relevantWeekly).toBe(5 * 1000 * 1 + 5 * 2000 * 0.3);
  });

  it('is unaffected by the business-hour fit weights', () => {
    const counts = observation(1000, 2000, 3000);
    const a = metrics(counts, {}, { am: 60, pm: 15, sat: 25 });
    const b = metrics(counts, {}, { am: 10, pm: 35, sat: 55 });
    expect(a.relevantWeekly).toBe(b.relevantWeekly);
  });

  it('divides by rent in thousands for footfall per $1,000', () => {
    const m = metrics(observation(1000, 2000, 3000), { rent: { monthly: 20000, basis: 'Tract median', provenance: 'nyc-dof-storefront-registry' } });
    expect(m.footfallPer1000).toBe(Math.round(18000 / 20));
  });
});

describe('hourly normalization and business-hour fit', () => {
  it('turns each window into people per hour before weighting', () => {
    const m = metrics(observation(1000, 2100, 3000));
    expect(m.windows.map((w) => w.perHour)).toEqual([500, 700, 1500]);
  });

  it('weights the hourly rates by the business shares', () => {
    const m = metrics(observation(1000, 2100, 3000), {}, { am: 60, pm: 15, sat: 25 });
    expect(m.fit).toBe(Math.round(500 * 0.6 + 700 * 0.15 + 1500 * 0.25));
  });

  it('divides the fit by rent in thousands', () => {
    const m = metrics(observation(1000, 2100, 3000), {
      rent: { monthly: 5000, basis: 'Tract median', provenance: 'nyc-dof-storefront-registry' },
    });
    expect(m.fitPer1000).toBe(Math.round((m.fit as number) / 5));
  });

  it('is a rate, so it does not equal the weekly total', () => {
    const m = metrics(observation(1000, 2100, 3000));
    expect(m.fit).not.toBe(m.relevantWeekly);
  });
});

describe('default business weights', () => {
  it('matches the documented shares', () => {
    const byId = Object.fromEntries(PROFILES.map((p) => [p.id, p.fitWeights]));
    expect(byId.coffee).toEqual({ am: 60, pm: 15, sat: 25 });
    expect(byId.restaurant).toEqual({ am: 10, pm: 55, sat: 35 });
    expect(byId.boutique).toEqual({ am: 10, pm: 35, sat: 55 });
    expect(byId.gym).toEqual({ am: 35, pm: 50, sat: 15 });
    expect(byId.convenience).toEqual({ am: 34, pm: 33, sat: 33 });
  });

  it('totals 100 for every profile', () => {
    for (const p of PROFILES) expect(fitWeightsTotal(p.fitWeights)).toBe(100);
  });
});

describe('weight validation', () => {
  it('accepts a total of 100 and rejects anything else', () => {
    expect(fitWeightsValid({ am: 60, pm: 15, sat: 25 })).toBe(true);
    expect(fitWeightsValid({ am: 60, pm: 15, sat: 20 })).toBe(false);
    expect(fitWeightsValid({ am: 60, pm: 15, sat: 30 })).toBe(false);
  });
});

// An office block that peaks on weekday mornings and empties on Saturday,
// against a shopping block with the opposite shape.
const OFFICE = observation(9000, 6000, 800);
const SHOPPING = observation(3000, 9000, 11000);

describe('rankings respond to the business profile', () => {
  const fitFor = (obs: Observation, id: string) =>
    metrics(obs, {}, PROFILES.find((p) => p.id === id)!.fitWeights).fit as number;

  it('ranks the office block above the shopping block for a coffee shop', () => {
    expect(fitFor(OFFICE, 'coffee')).toBeGreaterThan(fitFor(SHOPPING, 'coffee'));
  });

  it('flips the order for a boutique', () => {
    expect(fitFor(SHOPPING, 'boutique')).toBeGreaterThan(fitFor(OFFICE, 'boutique'));
  });

  it('leaves the weekly totals untouched when only the fit weights change', () => {
    const weekly = (obs: Observation, id: string) =>
      metrics(obs, {}, PROFILES.find((p) => p.id === id)!.fitWeights).relevantWeekly;
    expect(weekly(OFFICE, 'coffee')).toBe(weekly(OFFICE, 'boutique'));
    expect(weekly(SHOPPING, 'coffee')).toBe(weekly(SHOPPING, 'boutique'));
  });
});

describe('missing data', () => {
  it('reports no rent metrics when the rent is missing but keeps the traffic', () => {
    const m = metrics(observation(1000, 2100, 3000), { rent: null });
    expect(m.monthlyRent).toBeNull();
    expect(m.footfallPer1000).toBeNull();
    expect(m.fitPer1000).toBeNull();
    expect(m.annualPsf).toBeNull();
    expect(m.relevantWeekly).toBe(5 * 1000 + 5 * 2100 + 3000);
    expect(m.fit).not.toBeNull();
  });

  it('reports no fit when a weighted window was not counted', () => {
    const m = metrics(observation(1000, null, 3000));
    expect(m.fit).toBeNull();
    expect(m.quality.level).toBe('Partial');
  });

  it('still reports a fit when the uncounted window carries no weight', () => {
    const m = metrics(observation(1000, null, 3000), {}, { am: 50, pm: 0, sat: 50 });
    expect(m.fit).toBe(Math.round(500 * 0.5 + 1500 * 0.5));
  });

  it('reports nothing at all when no count location is matched', () => {
    const m = metrics(undefined);
    expect(m.relevantWeekly).toBeNull();
    expect(m.fit).toBeNull();
    expect(m.quality.level).toBe('None');
  });
});

describe('sorting and filtering', () => {
  const row = (
    id: string,
    obs: Observation | undefined,
    rent: number | null,
    fit: Record<WindowId, number> = COFFEE_FIT,
  ) => {
    const over: Partial<Listing> = {
      id,
      rent: rent === null ? null : { monthly: rent, basis: 'Tract median', provenance: 'nyc-dof-storefront-registry' as const },
    };
    return { listing: listing(over), obs, metrics: metrics(obs, over, fit) };
  };

  const complete = row('A', observation(1000, 2100, 3000), 10000);
  const cheaper = row('B', observation(1000, 2100, 3000), 5000);
  const noRent = row('C', observation(1000, 2100, 3000), null);
  const noTraffic = row('D', undefined, 10000);

  it('puts incomplete rows last in both modes', () => {
    for (const mode of ['weekly', 'fit'] as const) {
      const sorted = sortRows([noRent, complete, noTraffic, cheaper], 'value', mode);
      expect(sorted.map((r) => r.listing.id)).toEqual(['B', 'A', 'C', 'D']);
    }
  });

  it('keeps incomplete rows visible rather than dropping them', () => {
    const kept = applyFilters([complete, noRent, noTraffic], {
      maxRent: null,
      minSqft: null,
      availableOnly: false,
      keepMissingRent: true,
    });
    expect(kept).toHaveLength(3);
  });

  it('sorts by the metric belonging to the active mode', () => {
    const boutique = PROFILES.find((p) => p.id === 'boutique')!.fitWeights;
    const office = row('office', OFFICE, 10000, boutique);
    const shopping = row('shopping', SHOPPING, 10000, boutique);
    // The office block wins on weekly volume; the boutique fit prefers the shopping block.
    expect(sortRows([shopping, office], 'traffic', 'weekly')[0].listing.id).toBe('office');
    expect(sortRows([shopping, office], 'traffic', 'fit')[0].listing.id).toBe('shopping');
  });
});

describe('mode accessors', () => {
  it('return the metric matching the mode', () => {
    const m = metrics(observation(1000, 2100, 3000));
    expect(primaryValue(m, 'weekly')).toBe(m.relevantWeekly);
    expect(primaryValue(m, 'fit')).toBe(m.fit);
    expect(primaryPer1000(m, 'weekly')).toBe(m.footfallPer1000);
    expect(primaryPer1000(m, 'fit')).toBe(m.fitPer1000);
  });
});
