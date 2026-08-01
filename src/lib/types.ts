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
  basis: string;
  provenance: 'demo' | 'user';
};

export type Listing = {
  id: string;
  observationId: string;
  blockfront: string;
  side: string;
  lat: number;
  lon: number;
  status: string;
  squareFeet: number | null;
  rent: Rent | null;
  listedOn: string | null;
  note: string | null;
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
