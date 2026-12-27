export interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Default central coordinates for each of the 6 dataset cities.
 * Used when a user or eval profile specifies a city without exact lat/lng.
 */
export const CITY_COORDINATES: Record<string, Coordinates> = {
  bengaluru: { latitude: 12.9716, longitude: 77.5946 },
  bangalore: { latitude: 12.9716, longitude: 77.5946 },
  mumbai: { latitude: 19.076, longitude: 72.8777 },
  delhi: { latitude: 28.6139, longitude: 77.209 },
  hyderabad: { latitude: 17.385, longitude: 78.4867 },
  chennai: { latitude: 13.0827, longitude: 80.2707 },
  pune: { latitude: 18.5204, longitude: 73.8567 },
};

export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export function getCityCoordinates(city?: string | null): Coordinates {
  if (!city) return CITY_COORDINATES.bengaluru;
  const key = city.trim().toLowerCase();
  return CITY_COORDINATES[key] ?? CITY_COORDINATES.bengaluru;
}

export function normalizeCity(city?: string | null): string | undefined {
  if (!city) return undefined;
  const c = city.trim().toLowerCase();
  const map: Record<string, string> = {
    bengaluru: 'Bengaluru',
    bangalore: 'Bengaluru',
    blr: 'Bengaluru',
    mumbai: 'Mumbai',
    bombay: 'Mumbai',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    hyderabad: 'Hyderabad',
    hyd: 'Hyderabad',
    chennai: 'Chennai',
    madras: 'Chennai',
    pune: 'Pune',
  };
  return map[c] ?? city.trim();
}

const EARTH_RADIUS_KM = 6371;

/**
 * Computes great-circle distance in kilometers using the Haversine formula.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

/**
 * Documented travel-time estimation formula:
 * - City traffic average speed: 22 km/h (with 1.25x road-winding factor over straight-line Haversine)
 * - Minimum rider pickup/dropoff overhead: 4 minutes
 * - Capped at 65 minutes for very distant coordinates
 */
export function estimateTravelMinutes(distanceKm: number): number {
  const roadDistanceKm = distanceKm * 1.25;
  const avgSpeedKmPerMin = 22 / 60;
  const ridingMinutes = roadDistanceKm / avgSpeedKmPerMin;
  return Math.max(4, Math.min(65, Math.round(ridingMinutes + 4)));
}

/**
 * Delivery ETA = dish preparation time + distance-based travel time.
 */
export function calculateDeliveryEta(
  restaurantCoords: Coordinates,
  userCoords: Coordinates,
  prepMinutes: number,
): { distanceKm: number; travelMinutes: number; prepMinutes: number; etaMinutes: number } {
  const distanceKm = haversineDistanceKm(restaurantCoords, userCoords);
  const travelMinutes = estimateTravelMinutes(distanceKm);
  const safePrep = Math.max(5, Math.round(prepMinutes));
  return {
    distanceKm,
    travelMinutes,
    prepMinutes: safePrep,
    etaMinutes: safePrep + travelMinutes,
  };
}
