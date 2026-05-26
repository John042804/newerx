const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const zlib = require("node:zlib");

const root = __dirname;
const port = Number(process.env.PORT || 4173);
const cache = new Map();
const symbolAliases = {
  "^XNDU": "^NDX",
  XND: "^NDX",
  NDX: "^NDX",
  NASDAQ100: "^NDX",
  "NASDAQ-100": "^NDX",
  VIX: "^VIX",
  US10Y: "^TNX",
  TNX: "^TNX",
  WTI: "CL=F",
  DXY: "DX-Y.NYB",
  BTC: "BTC-USD",
  ETH: "ETH-USD"
};
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png"
};

const worldActivityCategories = {
  conflict: {
    label: "War / conflict",
    color: "#ff637f",
    eventRoots: new Set(["18", "19", "20"]),
    keywords: /\b(war|missile|airstrike|drone|shelling|invasion|combat|battle|attack|military|troops?|ceasefire)\b/i
  },
  tariff: {
    label: "Tariff / trade",
    color: "#f0bf5b",
    eventRoots: new Set([]),
    keywords: /\b(tariff|tariffs|duties|duty|trade|import|imports|export|exports|sanction|sanctions|customs)\b/i
  },
  unrest: {
    label: "Civil unrest",
    color: "#b48cff",
    eventRoots: new Set(["14"]),
    keywords: /\b(protest|protests|riot|riots|strike|strikes|unrest|demonstration)\b/i
  },
  energy: {
    label: "Energy / supply",
    color: "#5fc9f3",
    eventRoots: new Set([]),
    keywords: /\b(oil|gas|energy|pipeline|shipping|port|supply-chain|supplychain|freight|refinery|lng)\b/i
  },
  disaster: {
    label: "Disaster / climate",
    color: "#42e39b",
    eventRoots: new Set([]),
    keywords: /\b(earthquake|flood|wildfire|hurricane|storm|drought|landslide|evacuation|cyclone|typhoon)\b/i
  },
  policy: {
    label: "Policy / diplomacy",
    color: "#f2f6f3",
    eventRoots: new Set(["03", "04", "05"]),
    keywords: /\b(policy|minister|summit|treaty|diplomacy|election|regulation|parliament|government)\b/i
  }
};
const worldOutlineUrl = "https://raw.githubusercontent.com/holtzy/D3-graph-gallery/master/DATA/world.geojson";
const worldOutlineSource = "Natural Earth country outlines via public GeoJSON";

function decodeXml(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .trim();
}

function tagValue(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(body);
}

function cacheGet(key, maxAgeMs) {
  const item = cache.get(key);
  if (!item) return null;
  if (Date.now() - item.createdAt > maxAgeMs) return null;
  return item.value;
}

function cacheSet(key, value) {
  cache.set(key, { createdAt: Date.now(), value });
  return value;
}

function cacheStale(key) {
  return cache.get(key)?.value || null;
}

async function fetchText(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 NewerX/1.0" }
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Request ${response.status}: ${text.slice(0, 90)}`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBuffer(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 NewerX/1.0" }
    });
    if (!response.ok) throw new Error(`Request ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

function unzipFirstFile(buffer) {
  const signature = buffer.readUInt32LE(0);
  if (signature !== 0x04034b50) throw new Error("GDELT ZIP header not recognized");
  const method = buffer.readUInt16LE(8);
  const compressedSize = buffer.readUInt32LE(18);
  const fileNameLength = buffer.readUInt16LE(26);
  const extraLength = buffer.readUInt16LE(28);
  const start = 30 + fileNameLength + extraLength;
  const end = compressedSize ? start + compressedSize : buffer.length;
  const compressed = buffer.subarray(start, end);
  if (method === 0) return compressed.toString("utf8");
  if (method === 8) return zlib.inflateRawSync(compressed).toString("utf8");
  throw new Error(`Unsupported GDELT ZIP compression method ${method}`);
}

function parseGdeltDate(value = "") {
  const text = String(value);
  if (text.length < 14) return null;
  const iso = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}T${text.slice(8, 10)}:${text.slice(10, 12)}:${text.slice(12, 14)}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function titleFromUrl(sourceUrl = "") {
  try {
    const url = new URL(sourceUrl);
    const last = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() || url.hostname);
    const cleaned = last
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
      .slice(0, 120);
    return /^\d+$/.test(cleaned.trim()) ? url.hostname.replace(/^www\./, "") : cleaned;
  } catch {
    return "Source article";
  }
}

function activityCategory(fields) {
  const eventRoot = fields[28] || "";
  const sourceUrl = fields[60] || "";
  const eventCode = fields[26] || "";
  const actionName = fields[52] || "";
  const haystack = `${sourceUrl} ${actionName} ${eventCode}`;
  const matched = Object.entries(worldActivityCategories).find(([, category]) =>
    category.eventRoots.has(eventRoot) || category.keywords.test(haystack)
  );
  if (!matched) return null;
  return { id: matched[0], ...matched[1], eventRoot, eventCode };
}

function eventToneLabel(quadClass) {
  if (quadClass === "4") return "Material conflict";
  if (quadClass === "3") return "Verbal conflict";
  if (quadClass === "2") return "Material cooperation";
  if (quadClass === "1") return "Verbal cooperation";
  return "Reported event";
}

function parseGdeltExport(csvText) {
  return csvText
    .trim()
    .split(/\n+/)
    .map((line) => line.split("\t"))
    .map((fields) => {
      const category = activityCategory(fields);
      const geoType = Number(fields[51]) || 0;
      const lat = Number(fields[56]);
      const lon = Number(fields[57]);
      const sourceUrl = fields[60] || "";
      if (!category || geoType < 1 || !Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0) || !sourceUrl) return null;
      const mentions = Number(fields[31]) || 0;
      const articles = Number(fields[33]) || 0;
      const tone = Number(fields[34]) || 0;
      let host = "source";
      try {
        host = new URL(sourceUrl).hostname.replace(/^www\./, "");
      } catch {}
      return {
        id: fields[0],
        category: category.id,
        categoryLabel: category.label,
        categoryColor: category.color,
        eventCode: category.eventCode,
        eventRoot: category.eventRoot,
        eventTone: eventToneLabel(fields[29]),
        location: fields[52] || fields[53] || "GDELT geocoded location",
        country: fields[53] || "",
        lat,
        lon,
        mentions,
        articles,
        tone,
        rank: mentions * 2 + articles + Math.abs(tone),
        sourceUrl,
        sourceHost: host,
        title: titleFromUrl(sourceUrl),
        publishedAt: parseGdeltDate(fields[59]),
        source: "GDELT 2.0 Event Database"
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.rank - a.rank);
}

async function fetchGdeltActivity() {
  const cached = cacheGet("world-activity", 4 * 60 * 1000);
  if (cached) return { ...cached, cache: "hit" };
  const startedAt = Date.now();
  const updateText = await fetchText("http://data.gdeltproject.org/gdeltv2/lastupdate.txt", 7000);
  const exportUrl = updateText.split(/\n/).map((line) => line.trim().split(/\s+/)[2]).find((item) => item?.endsWith(".export.CSV.zip"));
  if (!exportUrl) throw new Error("GDELT latest export URL not found");
  const latestStamp = exportUrl.match(/\/(\d{14})\.export\.CSV\.zip$/)?.[1];
  const exportUrls = [exportUrl];
  if (latestStamp) {
    const start = Date.UTC(
      Number(latestStamp.slice(0, 4)),
      Number(latestStamp.slice(4, 6)) - 1,
      Number(latestStamp.slice(6, 8)),
      Number(latestStamp.slice(8, 10)),
      Number(latestStamp.slice(10, 12)),
      Number(latestStamp.slice(12, 14))
    );
    for (let index = 1; index <= 3; index += 1) {
      const date = new Date(start - index * 15 * 60 * 1000);
      const stamp = date.toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
      exportUrls.push(`http://data.gdeltproject.org/gdeltv2/${stamp}.export.CSV.zip`);
    }
  }
  const settled = await Promise.allSettled(exportUrls.map(async (url) => unzipFirstFile(await fetchBuffer(url, 12000))));
  const csv = settled.filter((item) => item.status === "fulfilled").map((item) => item.value).join("\n");
  const seen = new Set();
  const items = parseGdeltExport(csv)
    .filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .slice(0, 260);
  const categories = Object.entries(worldActivityCategories).map(([id, category]) => ({
    id,
    label: category.label,
    color: category.color,
    count: items.filter((item) => item.category === id).length
  }));
  const payload = {
    source: "GDELT 2.0 Event Database",
    sourceUrl: exportUrl,
    cadence: "GDELT raw event exports update around every 15 minutes; NewerX displays the latest available hour",
    fetchedAt: Date.now(),
    latencyMs: Date.now() - startedAt,
    cache: "miss",
    categories,
    items
  };
  return cacheSet("world-activity", payload);
}

function simplifyGeoRing(ring = []) {
  const clean = ring
    .map((point) => [Number(point[0]), Number(point[1])])
    .filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat) && lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90);
  if (clean.length < 3) return [];
  const maxPoints = clean.length > 900 ? 160 : clean.length > 360 ? 110 : clean.length > 160 ? 70 : clean.length;
  const step = Math.max(1, Math.ceil(clean.length / maxPoints));
  const simplified = clean.filter((_, index) => index % step === 0);
  const first = simplified[0];
  const last = simplified[simplified.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) simplified.push(first);
  return simplified;
}

function ringsFromGeometry(geometry) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") {
    return geometry.coordinates.map(simplifyGeoRing).filter((ring) => ring.length >= 4);
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates
      .flatMap((polygon) => polygon.map(simplifyGeoRing))
      .filter((ring) => ring.length >= 4);
  }
  return [];
}

async function fetchWorldOutline() {
  const cached = cacheGet("world-outline", 24 * 60 * 60 * 1000);
  if (cached) return { ...cached, cache: "hit" };
  const startedAt = Date.now();
  const text = await fetchText(worldOutlineUrl, 10000);
  const geojson = JSON.parse(text);
  const countries = (geojson.features || [])
    .map((feature) => ({
      name: feature.properties?.name || feature.properties?.NAME || "Country outline",
      rings: ringsFromGeometry(feature.geometry)
    }))
    .filter((feature) => feature.rings.length);
  const payload = {
    source: worldOutlineSource,
    sourceUrl: worldOutlineUrl,
    fetchedAt: Date.now(),
    latencyMs: Date.now() - startedAt,
    cache: "miss",
    countries
  };
  return cacheSet("world-outline", payload);
}

function cleanSymbol(symbol) {
  const cleaned = String(symbol || "NVDA").toUpperCase().replace(/[^A-Z0-9.^=-]/g, "");
  return symbolAliases[cleaned] || cleaned || "NVDA";
}

function chartRequestFor(label) {
  const map = {
    "1m": { range: "1d", interval: "1m" },
    "5m": { range: "5d", interval: "5m" },
    "15m": { range: "5d", interval: "15m" },
    "1h": { range: "1mo", interval: "60m" },
    "1D": { range: "1d", interval: "5m" },
    "1M": { range: "1mo", interval: "1d" },
    "3M": { range: "3mo", interval: "1d" },
    "1Y": { range: "1y", interval: "1d" }
  };
  return map[label] || { range: label || "1mo", interval: "1d" };
}

async function fetchYahooChart(symbol, range = "1mo", interval = "1d", timeoutMs = 850) {
  const resolvedSymbol = cleanSymbol(symbol);
  const cacheKey = `chart:${resolvedSymbol}:${range}:${interval}`;
  const cached = cacheGet(cacheKey, interval.includes("m") ? 2500 : range === "1d" ? 5000 : 20000);
  if (cached) return { ...cached, cache: "hit" };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const includePrePost = interval.includes("m") || interval === "60m";
  const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(resolvedSymbol)}?range=${range}&interval=${interval}&includePrePost=${includePrePost}&events=div%7Csplit`;

  try {
    const startedAt = Date.now();
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 NewerX/1.0",
        Accept: "application/json"
      }
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Yahoo ${response.status}: ${text.slice(0, 90)}`);
    }
    const data = JSON.parse(text);
    const result = data.chart?.result?.[0];
    if (!result) throw new Error(data.chart?.error?.description || "Yahoo returned no chart result");
    const quote = result.indicators?.quote?.[0] || {};
    const timestamps = result.timestamp || [];
    const candles = timestamps
      .map((timestamp, index) => ({
        day: index,
        time: timestamp * 1000,
        open: quote.open?.[index],
        high: quote.high?.[index],
        low: quote.low?.[index],
        close: quote.close?.[index],
        volume: quote.volume?.[index] || 0
      }))
      .filter((candle) => [candle.open, candle.high, candle.low, candle.close].every(Number.isFinite));
    const meta = result.meta || {};
    const latest = meta.regularMarketPrice ?? candles.at(-1)?.close ?? null;
    const previousClose = meta.previousClose ?? meta.regularMarketPreviousClose ?? meta.chartPreviousClose ?? candles.at(-2)?.close ?? latest;
    const payload = {
      source: "Yahoo Finance",
      cache: "miss",
      symbol: resolvedSymbol,
      requestedSymbol: String(symbol || resolvedSymbol).toUpperCase(),
      latencyMs: Date.now() - startedAt,
      fetchedAt: Date.now(),
      meta: {
        name: meta.longName || meta.shortName || resolvedSymbol,
        currency: meta.currency || "USD",
        exchange: meta.fullExchangeName || meta.exchangeName || "",
        instrumentType: meta.instrumentType || "",
        marketTime: meta.regularMarketTime ? meta.regularMarketTime * 1000 : null,
        price: latest,
        previousClose,
        dayHigh: meta.regularMarketDayHigh ?? null,
        dayLow: meta.regularMarketDayLow ?? null,
        volume: meta.regularMarketVolume ?? 0,
        fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh ?? null,
        fiftyTwoWeekLow: meta.fiftyTwoWeekLow ?? null
      },
      candles
    };
    return cacheSet(cacheKey, payload);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYahooNews(symbol, timeoutMs = 2200) {
  const resolvedSymbol = cleanSymbol(symbol);
  const cacheKey = `news:${resolvedSymbol}`;
  const cached = cacheGet(cacheKey, 10 * 60 * 1000);
  if (cached) return cached;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(resolvedSymbol)}&region=US&lang=en-US`;

  try {
    const startedAt = Date.now();
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 NewerX/1.0",
        Accept: "application/rss+xml,text/xml"
      }
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Yahoo News ${response.status}: ${text.slice(0, 90)}`);
    const items = [...text.matchAll(/<item\b[\s\S]*?<\/item>/gi)]
      .slice(0, 8)
      .map((match) => {
        const item = match[0];
        const title = tagValue(item, "title");
        const link = tagValue(item, "link");
        const publishedAt = tagValue(item, "pubDate");
        const summary = tagValue(item, "description").replace(/<[^>]*>/g, "").slice(0, 260);
        const source = tagValue(item, "source") || "Yahoo Finance";
        return {
          symbol: resolvedSymbol,
          title,
          link,
          publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null,
          summary,
          source
        };
      })
      .filter((item) => item.title && item.link);
    return cacheSet(cacheKey, { symbol: resolvedSymbol, latencyMs: Date.now() - startedAt, items });
  } catch (error) {
    const stale = cacheStale(cacheKey);
    if (stale) return { ...stale, stale: true, error: error.message };
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function handleQuotes(req, res, url) {
  const symbols = (url.searchParams.get("symbols") || "NVDA,AAPL,MSFT")
    .split(",")
    .map((item) => cleanSymbol(item.trim()))
    .filter(Boolean)
    .slice(0, 24);
  const startedAt = Date.now();
  const settled = await Promise.allSettled(symbols.map((symbol) => fetchYahooChart(symbol, "1d", "5m", 850)));
  const quotes = settled.map((item, index) => {
    if (item.status === "rejected") {
      return { symbol: symbols[index], source: "Yahoo Finance", error: item.reason.message };
    }
    const { meta, symbol, latencyMs, fetchedAt, cache: cacheState } = item.value;
    const change = meta.price && meta.previousClose ? meta.price - meta.previousClose : 0;
    const changePercent = meta.previousClose ? (change / meta.previousClose) * 100 : 0;
    return {
      symbol,
      name: meta.name,
      price: meta.price,
      previousClose: meta.previousClose,
      change,
      changePercent,
      dayHigh: meta.dayHigh,
      dayLow: meta.dayLow,
      volume: meta.volume,
      currency: meta.currency,
      exchange: meta.exchange,
      instrumentType: meta.instrumentType,
      marketTime: meta.marketTime,
      fetchedAt,
      cache: cacheState,
      source: "Yahoo Finance",
      latencyMs
    };
  });
  send(res, 200, JSON.stringify({ source: "Yahoo Finance", latencyMs: Date.now() - startedAt, quotes }));
}

async function handleChart(req, res, url) {
  const symbol = url.searchParams.get("symbol") || "NVDA";
  const config = chartRequestFor(url.searchParams.get("range") || "1D");
  const payload = await fetchYahooChart(symbol, config.range, config.interval, 2200);
  send(res, 200, JSON.stringify(payload));
}

async function handleCharts(req, res, url) {
  const symbols = (url.searchParams.get("symbols") || "NVDA,AAPL,MSFT")
    .split(",")
    .map((item) => cleanSymbol(item.trim()))
    .filter(Boolean)
    .slice(0, 18);
  const config = chartRequestFor(url.searchParams.get("range") || "3M");
  const startedAt = Date.now();
  const settled = await Promise.allSettled(symbols.map((symbol) => fetchYahooChart(symbol, config.range, config.interval, 2600)));
  const charts = settled.map((item, index) => {
    if (item.status === "rejected") {
      return { symbol: symbols[index], source: "Yahoo Finance", error: item.reason.message };
    }
    return item.value;
  });
  send(res, 200, JSON.stringify({ source: "Yahoo Finance", range: url.searchParams.get("range") || "3M", latencyMs: Date.now() - startedAt, charts }));
}

async function handleNews(req, res, url) {
  const symbols = (url.searchParams.get("symbols") || "QQQ,SPY,NVDA,AAPL,MSFT")
    .split(",")
    .map((item) => cleanSymbol(item.trim()))
    .filter(Boolean)
    .slice(0, 8);
  const startedAt = Date.now();
  const settled = await Promise.allSettled(symbols.map((symbol) => fetchYahooNews(symbol, 2600)));
  const seen = new Set();
  const items = [];
  const errors = [];
  settled.forEach((item, index) => {
    if (item.status === "rejected") {
      errors.push({ symbol: symbols[index], error: item.reason.message });
      return;
    }
    item.value.items.forEach((newsItem) => {
      const key = newsItem.link || newsItem.title;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(newsItem);
    });
  });
  items.sort((a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0));
  send(res, 200, JSON.stringify({ source: "Yahoo Finance RSS", latencyMs: Date.now() - startedAt, fetchedAt: Date.now(), items: items.slice(0, 24), errors }));
}

async function handleWorldActivity(req, res) {
  try {
    const payload = await fetchGdeltActivity();
    send(res, 200, JSON.stringify(payload));
  } catch (error) {
    const stale = cacheStale("world-activity");
    if (stale) {
      send(res, 200, JSON.stringify({ ...stale, cache: "stale", error: error.message }));
      return;
    }
    send(res, 502, JSON.stringify({ source: "GDELT 2.0 Event Database", error: error.message, fetchedAt: Date.now(), items: [], categories: [] }));
  }
}

async function handleWorldOutline(req, res) {
  try {
    const payload = await fetchWorldOutline();
    send(res, 200, JSON.stringify(payload));
  } catch (error) {
    const stale = cacheStale("world-outline");
    if (stale) {
      send(res, 200, JSON.stringify({ ...stale, cache: "stale", error: error.message }));
      return;
    }
    send(res, 502, JSON.stringify({ source: worldOutlineSource, error: error.message, fetchedAt: Date.now(), countries: [] }));
  }
}

async function serveStatic(req, res, url) {
  const requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(root, requested));
  if (!filePath.startsWith(root)) {
    send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return;
  }
  try {
    const data = await fs.readFile(filePath);
    send(res, 200, data, mimeTypes[path.extname(filePath)] || "application/octet-stream");
  } catch {
    send(res, 404, "Not found", "text/plain; charset=utf-8");
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === "/api/quotes") return await handleQuotes(req, res, url);
    if (url.pathname === "/api/chart") return await handleChart(req, res, url);
    if (url.pathname === "/api/charts") return await handleCharts(req, res, url);
    if (url.pathname === "/api/news") return await handleNews(req, res, url);
    if (url.pathname === "/api/world-activity") return await handleWorldActivity(req, res);
    if (url.pathname === "/api/world-outline") return await handleWorldOutline(req, res);
    return await serveStatic(req, res, url);
  } catch (error) {
    send(res, 502, JSON.stringify({ source: "Yahoo Finance", error: error.message, fetchedAt: Date.now() }));
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`NewerX running at http://127.0.0.1:${port}`);
});
