# NewerX

An original investor research terminal prototype with:

- Interactive candlestick chart with EMA, bands, volume, time ranges, and hover readouts
- Quant scoring using momentum, RSI, volatility, and moving-average trend
- Sourced News page powered by Yahoo Finance RSS headlines, links, publishers, and timestamps
- Portfolio builder stored locally in the browser
- Firebase-ready sign-up and log-in, with local fallback until Firebase config is added
- Signal scanner that uses live Yahoo candles for quant output and refuses to score without source data
- Market command center with global pulse cards, tracked symbols, live move alerts, and data-integrity notes
- Equity screener with signal, trend, RSI, volatility, price, and source-status columns
- Thesis notes, scenario planner, catalyst tracker, allocation map, and portfolio diagnostics
- Intraday Yahoo charting for 1m, 5m, 15m, 1h, 1D, 1M, 3M, and 1Y views
- Quant bias model with technical, momentum, volume, volatility, macro, sourced headline-rule, GDELT world-risk, and data-quality attribution
- Scenario ranges for next 30 minutes, today, five days, and one month
- Chart overlays for EMA, Bollinger bands, VWAP, support, pivot, resistance, volume, and crosshair readouts
- Technical tape with VWAP state, MACD direction, ATR, support/resistance, and trend regime
- Risk/reward research plan with entry zone, invalidation, target, and R multiple
- Unified symbol search for standard Yahoo tickers and special symbols such as `BRK-B`, `^VIX`, `CL=F`, and `BTC-USD`
- Shareable terminal deep links like `/?symbol=BRK-B&range=1m`
- Symbol resolver for common aliases and user-entered market names such as `^XNDU -> ^NDX`, `VIX -> ^VIX`, `WTI -> CL=F`, and `BTC -> BTC-USD`

## Run

Run the Yahoo-backed app server:

```bash
node server.js
```

Then visit `http://localhost:4173`. The app uses same-origin API calls when served by the Node server, so hosted deployments do not need a hard-coded localhost port.

## Live Data Notes

The app pulls Yahoo Finance chart data through the local server at `/api/chart`, `/api/charts`, and `/api/quotes`, with short cache windows. It pulls sourced Yahoo Finance RSS headlines through `/api/news`, and GDELT geocoded event records plus Natural Earth outlines through `/api/world-activity` and `/api/world-outline`. The model uses transparent keyword rules for sourced headlines, a GDELT global-risk overlay, and data-quality/freshness gates. If a source rate-limits or times out, the UI shows a waiting/error state instead of fabricating prices, candles, headlines, world events, or model scores. Firebase Auth can be enabled in `firebase-config.js`; when Firestore is enabled, signed-in users can sync portfolio entries and notes. A production version should still use licensed market data, filings, macro data, news APIs, audit logs, and legal/compliance review. Model scores are research support only and should not be treated as financial advice.

## Publish

See `PUBLISHING.md` for the Firebase account setup, Firestore rules, and free Render deployment steps. This app needs a Node host because the Yahoo, Yahoo RSS, GDELT, and map endpoints live in `server.js`; static-only hosting will not run those API routes.
