/** Domain types shared by the API server and the web client. */

export type SchoolType = 'National' | 'Provincial';
export type Gender = 'Boys' | 'Girls' | 'Mixed';
export type Medium = 'Sinhala' | 'Tamil' | 'English';

/** Filter value for language medium. `Both` = school offers Sinhala AND Tamil. */
export type MediumFilter = 'Sinhala' | 'Tamil' | 'Both';
export type SchoolTypeFilter = SchoolType | 'Both';

export interface LatLng {
  lat: number;
  lng: number;
}

/** A school as stored and served by the API. */
export interface School {
  id: number;
  censusNo: string | null;
  name: string;
  schoolType: SchoolType | null;
  district: string | null;
  educationZone: string | null;
  city: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Mediums of instruction offered by the school. */
  mediums: Medium[];
  gender: Gender | null;
  /** Grades taught, e.g. 1–13; null when unknown. */
  gradeFrom: number | null;
  gradeTo: number | null;
  /** Ministry category: 1AB, 1C, Type 2, Type 3. */
  category: string | null;
}

/** A school with coordinates, as returned by a radius search. */
export interface SchoolResult extends School {
  latitude: number;
  longitude: number;
  distanceKm: number;
}

export interface SearchFilters {
  medium?: MediumFilter;
  gender?: Gender;
  schoolType?: SchoolTypeFilter;
  district?: string;
  /** Only schools that teach Grade 1. */
  grade1?: boolean;
  /** Exact year span, e.g. "1-13" (Grades 1–13) or "6-13". */
  yearSpan?: string;
}

export interface SearchQuery extends SearchFilters {
  location: LatLng;
  radiusKm: number;
}

export interface SearchSummary {
  total: number;
  byType: { National: number; Provincial: number; Unspecified: number };
}

export interface SearchResponse {
  /** Echo of the query that produced these results (after validation/normalisation). */
  query: SearchQuery;
  summary: SearchSummary;
  results: SchoolResult[];
}

/**
 * Schools closer to home than a chosen school: the circle centred on home whose
 * radius is the distance to that school. `query.radiusKm` is that distance.
 */
export interface CloserResponse extends SearchResponse {
  target: SchoolResult;
}

/** Compact overview point: [id, latitude, longitude, type ('N' | 'P' | 'U'), name]. */
export type OverviewPoint = [number, number, number, 'N' | 'P' | 'U', string];

export interface MetaResponse {
  districts: string[];
  /** True when the data includes grade spans (enables the "Has Grade 1" filter). */
  hasGradeData: boolean;
  /** Year spans found among schools with a map location, e.g. [{ span: "1-13", count: 40 }]. */
  yearSpans: { span: string; count: number }[];
  totals: {
    schools: number;
    searchable: number;
    withoutCoordinates: number;
  };
  lastImport: {
    finishedAt: string;
    sourceFile: string;
    imported: number;
    rejected: number;
  } | null;
}

export interface GeocodeResult {
  label: string;
  lat: number;
  lng: number;
}

export interface ApiError {
  error: string;
  details?: string[];
}
