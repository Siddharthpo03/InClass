// inclass-backend/utils/geo.js
// Geofence helpers for attendance sessions.
//
// The faculty phone's position is the centre of the fence. A student is
// treated as inside when their reported position (minus its GPS accuracy)
// is within the session radius. GPS can be spoofed, so a failed check
// FLAGS the record for faculty review by default instead of rejecting it.
// Set GEOFENCE_MODE=block in .env to reject instead.

const EARTH_RADIUS_M = 6371000;

/** Great-circle distance in metres between two lat/lng points. */
function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

/** Returns a finite number or null. */
function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function isValidLatLng(lat, lng) {
  return (
    lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
  );
}

// A reading worse than this is too vague to prove anything either way.
const MAX_TRUSTED_ACCURACY_M = 150;

/**
 * Checks a student's reported location against a session's geofence.
 *
 * @param {{latitude:number|null, longitude:number|null, radius_m:number|null}} session
 * @param {{latitude?:any, longitude?:any, accuracy?:any}} reported
 * @returns {{
 *   applies: boolean,        // false when the session has no geofence
 *   inside: boolean|null,    // null when it could not be decided
 *   reason: string|null,     // flag reason when not clearly inside
 *   latitude: number|null, longitude: number|null,
 *   accuracy_m: number|null, distance_m: number|null
 * }}
 */
function checkGeofence(session, reported = {}) {
  const lat = toNumber(reported.latitude);
  const lng = toNumber(reported.longitude);
  const accuracy = toNumber(reported.accuracy);
  const hasStudentFix = isValidLatLng(lat, lng);

  const base = {
    latitude: hasStudentFix ? lat : null,
    longitude: hasStudentFix ? lng : null,
    accuracy_m: hasStudentFix && accuracy !== null && accuracy >= 0 ? accuracy : null,
    distance_m: null,
  };

  const centreLat = toNumber(session?.latitude);
  const centreLng = toNumber(session?.longitude);
  const radius = toNumber(session?.radius_m);

  if (!isValidLatLng(centreLat, centreLng) || radius === null) {
    return { ...base, applies: false, inside: null, reason: null };
  }

  if (!hasStudentFix) {
    return { ...base, applies: true, inside: null, reason: "location_unavailable" };
  }

  const distance = haversineMeters(centreLat, centreLng, lat, lng);
  const slack = Math.min(base.accuracy_m ?? 0, MAX_TRUSTED_ACCURACY_M);
  const result = { ...base, distance_m: Math.round(distance * 10) / 10, applies: true };

  if (distance - slack <= radius) {
    // Inside, but a very vague fix is still worth a second look.
    if (base.accuracy_m !== null && base.accuracy_m > MAX_TRUSTED_ACCURACY_M) {
      return { ...result, inside: null, reason: "low_gps_accuracy" };
    }
    return { ...result, inside: true, reason: null };
  }

  return { ...result, inside: false, reason: "outside_geofence" };
}

function geofenceMode() {
  return (process.env.GEOFENCE_MODE || "flag").toLowerCase() === "block" ? "block" : "flag";
}

module.exports = { haversineMeters, checkGeofence, geofenceMode, toNumber, isValidLatLng };