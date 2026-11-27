// BUG-011: the single position age curve. Development (development.mjs, ratings.mjs), the
// development view (development-ui.mjs) and the market (market-profile.mjs PEAK_AGE) used to keep
// their own tables (QB 29 here, 31 in the market), so CPU valuations drifted from how players
// actually develop.
//
// A player grows until PEAK_AGES[pos], holds his level for three more seasons and then declines.
// The market starts discounting him MARKET_PEAK_OFFSET years after the peak: the first season in
// which he can no longer improve, well before the decline shows in his ratings.
export const PEAK_AGES = Object.freeze({ QB: 29, RB: 25, WR: 27, TE: 28, OL: 29, DL: 28, LB: 27, CB: 26, S: 28, K: 32, P: 32 });
export const MARKET_PEAK_OFFSET = 1;
export const peakAge = (pos, fallback = 28) => PEAK_AGES[pos] ?? fallback;
export const marketPeakAges = () => Object.fromEntries(Object.entries(PEAK_AGES).map(([pos, age]) => [pos, age + MARKET_PEAK_OFFSET]));
