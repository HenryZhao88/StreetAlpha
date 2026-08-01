export type WindowId = 'am' | 'pm' | 'sat';

export type Season = {
  id: string;
  label: string;
  am: number | null;
  pm: number | null;
  md: number | null;
};

export type Observation = {
  id: string;
  borough: string;
  street: string;
  fromStreet: string | null;
  toStreet: string | null;
  lat: number;
  lon: number;
  pilot: boolean;
  seasons: Season[];
  latest: Season | null;
};

export type Rent = {
  monthly: number;
  perSquareFootMonth?: number;
  basis: string;
  provenance: 'nyc-dof-storefront-registry' | 'user';
};

export type Listing = {
  id: string;
  observationId: string;
  blockfront: string;
  lat: number;
  lon: number;
  tract: string;
  tractsSpanned: string[];
  addresses: string[];
  storefronts: number;
  vacantStorefronts: number | null;
  status: string;
  squareFeet: number | null;
  squareFeetBasis: string | null;
  rent: Rent | null;
};

export type TractRent = {
  rentPerSqFtMonth: number | null;
  averageRentPerSqFtMonth: number | null;
  medianSquareFeet: number | null;
  storefronts: number | null;
  leased: number | null;
  medianLeaseYears: number | null;
};

export type CounterSite = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  grid: number[][];
  total: number;
};

export type Profile = {
  id: string;
  label: string;
  note: string;
  weights: Record<WindowId, number>;
  fitWeights: Record<WindowId, number>;
};
