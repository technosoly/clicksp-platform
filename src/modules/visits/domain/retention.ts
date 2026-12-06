/**
 * The raw visit log (visit_hits) holds IP addresses, which are personal data,
 * so it is kept only this long; the nightly visits-purge job deletes older
 * rows. The per-day totals (visit_daily_stats) hold no personal data and stay.
 */
export const VISIT_RETENTION_DAYS = 90;

export const VISIT_LOG_PAGE_SIZE = 50;
