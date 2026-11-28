const CITY_DATA = {
  Chennai: { aqi: 92, pm25: 32, pm10: 58, no2: 18, status: "Moderate", tempC: 28 },
  Delhi: { aqi: 320, pm25: 185, pm10: 240, no2: 65, status: "Very Poor", tempC: 24 },
  Mumbai: { aqi: 118, pm25: 44, pm10: 82, no2: 25, status: "Moderate", tempC: 29 },
  Bengaluru: { aqi: 76, pm25: 24, pm10: 48, no2: 15, status: "Satisfactory", tempC: 23 },
};

export function listCities() {
  return Object.keys(CITY_DATA);
}

export function getCityAirQuality(cityName = "Chennai") {
  const matchedKey = Object.keys(CITY_DATA).find(
    (k) => k.toLowerCase() === String(cityName).trim().toLowerCase()
  );
  const location = matchedKey || "Chennai";
  const reading = CITY_DATA[location];
  return {
    location,
    aqi: reading.aqi,
    status: reading.status,
    aqi_standard: "illustrative-demo",
    temp_c: reading.tempC,
    pollutants: {
      pm25: { value: reading.pm25, unit: "µg/m³" },
      pm10: { value: reading.pm10, unit: "µg/m³" },
      no2: { value: reading.no2, unit: "µg/m³" },
    },
    source: "breathewise-demo-dataset",
    observed_at: new Date().toISOString(),
    is_stale: false,
    is_demo: true,
  };
}
