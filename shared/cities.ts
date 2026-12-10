export interface CityPreset {
  id: string
  name: string
  country: string
  lat: number
  lon: number
  tz: string
}

export const CITIES: readonly CityPreset[] = [
  {
    id: 'addis_ababa',
    name: 'Addis Ababa',
    country: 'ET',
    lat: 9.03,
    lon: 38.74,
    tz: 'Africa/Addis_Ababa',
  },
  {
    id: 'dire_dawa',
    name: 'Dire Dawa',
    country: 'ET',
    lat: 9.6,
    lon: 41.86,
    tz: 'Africa/Addis_Ababa',
  },
  {
    id: 'mekelle',
    name: 'Mekelle',
    country: 'ET',
    lat: 13.5,
    lon: 39.47,
    tz: 'Africa/Addis_Ababa',
  },
  {
    id: 'bahir_dar',
    name: 'Bahir Dar',
    country: 'ET',
    lat: 11.59,
    lon: 37.39,
    tz: 'Africa/Addis_Ababa',
  },
  {
    id: 'hawassa',
    name: 'Hawassa',
    country: 'ET',
    lat: 7.06,
    lon: 38.48,
    tz: 'Africa/Addis_Ababa',
  },
  { id: 'jimma', name: 'Jimma', country: 'ET', lat: 7.67, lon: 36.83, tz: 'Africa/Addis_Ababa' },
  { id: 'harar', name: 'Harar', country: 'ET', lat: 9.31, lon: 42.12, tz: 'Africa/Addis_Ababa' },
  { id: 'nairobi', name: 'Nairobi', country: 'KE', lat: -1.29, lon: 36.82, tz: 'Africa/Nairobi' },
  { id: 'cairo', name: 'Cairo', country: 'EG', lat: 30.04, lon: 31.24, tz: 'Africa/Cairo' },
  { id: 'riyadh', name: 'Riyadh', country: 'SA', lat: 24.71, lon: 46.68, tz: 'Asia/Riyadh' },
  { id: 'makkah', name: 'Makkah', country: 'SA', lat: 21.42, lon: 39.83, tz: 'Asia/Riyadh' },
  { id: 'madinah', name: 'Madinah', country: 'SA', lat: 24.47, lon: 39.61, tz: 'Asia/Riyadh' },
  { id: 'dubai', name: 'Dubai', country: 'AE', lat: 25.2, lon: 55.27, tz: 'Asia/Dubai' },
  {
    id: 'istanbul',
    name: 'Istanbul',
    country: 'TR',
    lat: 41.01,
    lon: 28.98,
    tz: 'Europe/Istanbul',
  },
  { id: 'london', name: 'London', country: 'GB', lat: 51.51, lon: -0.13, tz: 'Europe/London' },
  { id: 'toronto', name: 'Toronto', country: 'CA', lat: 43.65, lon: -79.38, tz: 'America/Toronto' },
  {
    id: 'washington_dc',
    name: 'Washington DC',
    country: 'US',
    lat: 38.91,
    lon: -77.04,
    tz: 'America/New_York',
  },
  {
    id: 'minneapolis',
    name: 'Minneapolis',
    country: 'US',
    lat: 44.98,
    lon: -93.27,
    tz: 'America/Chicago',
  },
  {
    id: 'kuala_lumpur',
    name: 'Kuala Lumpur',
    country: 'MY',
    lat: 3.14,
    lon: 101.69,
    tz: 'Asia/Kuala_Lumpur',
  },
  { id: 'jakarta', name: 'Jakarta', country: 'ID', lat: -6.21, lon: 106.85, tz: 'Asia/Jakarta' },
  { id: 'paris', name: 'Paris', country: 'FR', lat: 48.86, lon: 2.35, tz: 'Europe/Paris' },
  { id: 'berlin', name: 'Berlin', country: 'DE', lat: 52.52, lon: 13.4, tz: 'Europe/Berlin' },
  { id: 'khartoum', name: 'Khartoum', country: 'SD', lat: 15.5, lon: 32.56, tz: 'Africa/Khartoum' },
  {
    id: 'mogadishu',
    name: 'Mogadishu',
    country: 'SO',
    lat: 2.05,
    lon: 45.32,
    tz: 'Africa/Mogadishu',
  },
]

export function findCityById(id: string | null | undefined): CityPreset | undefined {
  if (!id) return undefined
  return CITIES.find((c) => c.id === id)
}
