# Safety, Data Quality, and Privacy Notes

## Air-quality data
- Label the AQI standard used by the provider; AQI scales are not universally interchangeable.
- Display source, monitoring station, units, and observation time.
- Distinguish measured readings, forecasts, and illustrative/demo values.
- Do not silently substitute stale readings for current readings.

## Household guidance
- Reduce pollution at the source wherever possible.
- Use a correctly sized, maintained particle filter where appropriate; HEPA filtration reduces airborne particles but does not remove every gaseous pollutant.
- Ventilate when outdoor air is cleaner than indoor air; do not recommend opening windows blindly during severe outdoor pollution.
- Use externally vented kitchen exhaust where possible.
- Do not present houseplants as a substitute for effective filtration or source control.

## Health communication
- The app is not a medical device and does not diagnose or treat conditions.
- Encourage users to follow official local advisories and clinician guidance where relevant.
- Avoid guarantees such as “safe air” or “prevents illness.”
- Recommendations for children, older adults, and people with heart/lung conditions should be cautious and aligned with authoritative public-health guidance.

## Impact calculations
- Explain baselines, distance, occupancy, vehicle type, and emission factors.
- Label all calculated savings as estimates.
- Never claim an individual's action caused a measured change in citywide AQI.

## Privacy and security
- Collect only data needed for personalization.
- Keep secrets and API keys server-side.
- Use secure authentication and database access rules.
- Provide consent, retention, deletion, and export controls before storing family profiles.
