const symbols = {
  NVDA: { name: "NVIDIA", sector: "Semiconductors" },
  AAPL: { name: "Apple", sector: "Consumer hardware" },
  MSFT: { name: "Microsoft", sector: "Cloud software" },
  TSLA: { name: "Tesla", sector: "Electric vehicles" },
  AMZN: { name: "Amazon", sector: "Commerce and cloud" },
  AMD: { name: "AMD", sector: "Semiconductors" },
  JPM: { name: "JPMorgan Chase", sector: "Banking" },
  XOM: { name: "Exxon Mobil", sector: "Energy" },
  AVGO: { name: "Broadcom", sector: "Semiconductors" },
  LLY: { name: "Eli Lilly", sector: "Healthcare" },
  COST: { name: "Costco", sector: "Retail" },
  UNH: { name: "UnitedHealth", sector: "Healthcare" }
};

const storageKeys = {
  portfolio: "newerx-portfolio",
  account: "newerx-account",
  session: "newerx-session",
  notes: "newerx-notes",
  news: "newerx-news-cache",
  legacyPortfolio: "aster-portfolio",
  legacyAccount: "aster-account",
  legacyNotes: "aster-notes"
};

const legacyStarterPortfolio = [
  { symbol: "NVDA", shares: 8, cost: 132 },
  { symbol: "MSFT", shares: 6, cost: 404 },
  { symbol: "JPM", shares: 10, cost: 188 },
  { symbol: "XOM", shares: 14, cost: 109 }
];

function isLegacyStarterPortfolio(portfolio) {
  return Array.isArray(portfolio)
    && portfolio.length === legacyStarterPortfolio.length
    && legacyStarterPortfolio.every((legacyHolding) =>
      portfolio.some((holding) =>
        holding.symbol === legacyHolding.symbol
        && Number(holding.shares) === legacyHolding.shares
        && Number(holding.cost) === legacyHolding.cost
      )
    );
}

function loadPortfolio() {
  const legacySaved = localStorage.getItem(storageKeys.legacyPortfolio);
  if (!localStorage.getItem(storageKeys.portfolio) && legacySaved) {
    localStorage.setItem(storageKeys.portfolio, legacySaved);
    localStorage.removeItem(storageKeys.legacyPortfolio);
  }
  const saved = JSON.parse(localStorage.getItem(storageKeys.portfolio) || "[]");
  if (isLegacyStarterPortfolio(saved)) {
    localStorage.setItem(storageKeys.portfolio, "[]");
    return [];
  }
  return Array.isArray(saved) ? saved : [];
}

function loadJsonWithLegacy(primaryKey, legacyKey, fallback) {
  const legacySaved = localStorage.getItem(legacyKey);
  if (!localStorage.getItem(primaryKey) && legacySaved) {
    localStorage.setItem(primaryKey, legacySaved);
    localStorage.removeItem(legacyKey);
  }
  return JSON.parse(localStorage.getItem(primaryKey) || fallback);
}

function loadCachedNews() {
  try {
    const cached = JSON.parse(localStorage.getItem(storageKeys.news) || "null");
    if (!cached || !Array.isArray(cached.items)) return { items: [], fetchedAt: null };
    const ageMs = Date.now() - Number(cached.fetchedAt || 0);
    if (ageMs > 24 * 60 * 60 * 1000) return { items: [], fetchedAt: null };
    return { items: cached.items, fetchedAt: cached.fetchedAt || null };
  } catch {
    return { items: [], fetchedAt: null };
  }
}

const bootParams = new URLSearchParams(window.location.search);
const validRanges = ["1m", "5m", "15m", "1h", "1D", "1M", "3M", "1Y"];
const symbolAliases = {
  "^XNDU": "^NDX",
  "XND": "^NDX",
  "NDX": "^NDX",
  "NASDAQ100": "^NDX",
  "NASDAQ-100": "^NDX",
  "VIX": "^VIX",
  "US10Y": "^TNX",
  "TNX": "^TNX",
  "WTI": "CL=F",
  "DXY": "DX-Y.NYB",
  "BTC": "BTC-USD",
  "ETH": "ETH-USD"
};
const bootSymbolRequested = normalizeSymbol(bootParams.get("symbol") || "NVDA");
const bootSymbolResolved = resolveSymbol(bootSymbolRequested);
const liveDataOrigin = "http://127.0.0.1:4186";
const dataOrigin = window.location.protocol === "file:" ? liveDataOrigin : "";
const cachedNews = loadCachedNews();

const state = {
  symbol: bootSymbolResolved,
  range: validRanges.includes(bootParams.get("range")) ? bootParams.get("range") : "1D",
  portfolio: loadPortfolio(),
  account: loadJsonWithLegacy(storageKeys.account, storageKeys.legacyAccount, "null"),
  sessionEmail: localStorage.getItem(storageKeys.session) || "",
  notes: loadJsonWithLegacy(storageKeys.notes, storageKeys.legacyNotes, "{}"),
  liveQuotes: {},
  liveCharts: {},
  newsItems: cachedNews.items,
  newsErrors: [],
  newsFetchedAt: cachedNews.fetchedAt,
  newsLatencyMs: null,
  newsStale: cachedNews.items.length > 0,
  newsFilter: "ALL",
  worldItems: [],
  worldCategories: [],
  worldOutline: [],
  worldOutlineSource: "",
  worldOutlineError: null,
  worldFetchedAt: null,
  worldLatencyMs: null,
  worldError: null,
  worldFilter: "all",
  worldPointer: null,
  feed: { source: "Yahoo Finance", fetchedAt: null, latencyMs: null, error: null, quoteError: null },
  aliasNotice: bootSymbolRequested !== bootSymbolResolved ? `Resolved ${bootSymbolRequested} to ${bootSymbolResolved}` : "",
  screenerFilter: "all",
  newsCycle: 0,
  authMode: "login",
  authProvider: "local",
  firebaseReady: false,
  firebaseUser: null,
  firebaseDataLoaded: false,
  firebaseSyncStatus: "",
  chart: [],
  pointerIndex: null,
  chartViewport: null,
  chartDrag: null,
  matrixViewports: [null, null, null, null],
  matrixPointers: [null, null, null, null],
  matrixDrags: [null, null, null, null]
};

state.matrixSymbols = ["^NDX", "QQQ", "SPY", "^VIX"];

window.asterDebug = state;

const firebaseState = {
  app: null,
  auth: null,
  db: null,
  modules: null,
  enabled: false,
  ready: false,
  error: null,
  syncTimer: null
};

const macroOverview = [
  { label: "S&P 500 ETF", symbol: "SPY", yahooSymbol: "SPY", format: "money" },
  { label: "Nasdaq 100 ETF", symbol: "QQQ", yahooSymbol: "QQQ", format: "money" },
  { label: "10Y yield", symbol: "US10Y", yahooSymbol: "^TNX", format: "yield" },
  { label: "VIX", symbol: "VIX", yahooSymbol: "^VIX", format: "number" },
  { label: "Oil futures", symbol: "WTI", yahooSymbol: "CL=F", format: "money" },
  { label: "Dollar index", symbol: "DXY", yahooSymbol: "DX-Y.NYB", format: "number" }
];

const topTickerSymbols = ["^NDX", "SPY", "QQQ", "^VIX", "^TNX", "NVDA", "AAPL", "MSFT", "TSLA", "AMZN", "AMD", "JPM"];

const dataIntegrityNotes = [
  "All displayed market prices, daily changes, and candles are sourced from Yahoo endpoints.",
  "Model scores are calculated research outputs, not factual claims about the future.",
  "News headlines are sourced from Yahoo Finance RSS and scored only with transparent keyword rules.",
  "Unknown symbols show waiting/error states rather than fabricated prices."
];

const catalystTemplates = [
  "Earnings calendar or index rebalance",
  "Volume expansion or contraction",
  "VWAP reclaim or rejection",
  "Support/resistance break",
  "Volatility regime change",
  "Correlation shift versus SPY/QQQ"
];

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const money = (value) =>
  value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value > 1000 ? 0 : 2
  });

function numberValue(value) {
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: value > 1000 ? 0 : 2 });
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function newsTime(value) {
  if (!value) return "Time unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function formatPrice(symbol, value) {
  if (!Number.isFinite(value)) return "Waiting";
  const resolved = resolveSymbol(symbol);
  if (resolved === "^TNX") return `${value.toFixed(3)}%`;
  if (resolved.startsWith("^")) return numberValue(value);
  return money(value);
}

function fetchJsonWithTimeout(url, timeoutMs = 950) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal, cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error(`Request failed: ${response.status}`);
      return response.json();
    })
    .finally(() => clearTimeout(timer));
}

function normalizeSymbol(value, fallback = "NVDA") {
  const cleaned = String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[^A-Z0-9.^=-]/g, "");
  return cleaned || fallback;
}

function resolveSymbol(value, fallback = "NVDA") {
  const normalized = normalizeSymbol(value, fallback);
  return symbolAliases[normalized] || normalized;
}

function profileFor(symbol) {
  const quote = quoteFor(symbol);
  const resolved = resolveSymbol(symbol);
  const local = symbols[resolved] || symbols[symbol];
  const isNonEquity = resolved.startsWith("^") || resolved.includes("=F") || resolved.endsWith("-USD");
  return {
    name: quote?.name || local?.name || resolved,
    sector: local?.sector || quote?.exchange || (isNonEquity ? "Market index" : "Imported ticker"),
    isNonEquity
  };
}

function chartKey(symbol, range) {
  return `${symbol.toUpperCase()}:${range}`;
}

function getSeries(symbol, range) {
  return getLiveSeries(symbol, range);
}

function getLiveSeries(symbol, range) {
  const resolved = resolveSymbol(symbol);
  return state.liveCharts[chartKey(resolved, range)]?.candles || state.liveCharts[chartKey(symbol, range)]?.candles || [];
}

function normalizeViewport(viewport, length, minVisible = 8) {
  if (!length) return { start: 0, end: 0 };
  const maxIndex = length - 1;
  const minCount = Math.min(length, minVisible);
  if (!viewport || !Number.isFinite(viewport.start) || !Number.isFinite(viewport.end)) {
    return { start: 0, end: maxIndex };
  }
  let start = Math.max(0, Math.min(maxIndex, Math.round(viewport.start)));
  let end = Math.max(0, Math.min(maxIndex, Math.round(viewport.end)));
  if (end < start) [start, end] = [end, start];
  if (end - start + 1 < minCount) {
    const center = (start + end) / 2;
    start = Math.round(center - (minCount - 1) / 2);
    end = start + minCount - 1;
  }
  if (start < 0) {
    end = Math.min(maxIndex, end - start);
    start = 0;
  }
  if (end > maxIndex) {
    start = Math.max(0, start - (end - maxIndex));
    end = maxIndex;
  }
  return { start, end };
}

function viewportSlice(candles, viewport, minVisible = 8) {
  const normalized = normalizeViewport(viewport, candles.length, minVisible);
  return { viewport: normalized, candles: candles.slice(normalized.start, normalized.end + 1) };
}

function zoomViewport(viewport, length, factor, anchorRatio = 0.5, minVisible = 8) {
  if (!length) return { start: 0, end: 0 };
  const current = normalizeViewport(viewport, length, minVisible);
  const visible = current.end - current.start + 1;
  const nextVisible = Math.max(Math.min(length, minVisible), Math.min(length, Math.round(visible * factor)));
  const anchor = current.start + anchorRatio * Math.max(1, visible - 1);
  let start = Math.round(anchor - anchorRatio * Math.max(1, nextVisible - 1));
  let end = start + nextVisible - 1;
  if (start < 0) {
    end -= start;
    start = 0;
  }
  if (end > length - 1) {
    start -= end - (length - 1);
    end = length - 1;
  }
  return normalizeViewport({ start, end }, length, minVisible);
}

function panViewport(viewport, length, delta, minVisible = 8) {
  const current = normalizeViewport(viewport, length, minVisible);
  const visible = current.end - current.start;
  return normalizeViewport({ start: current.start + delta, end: current.start + delta + visible }, length, minVisible);
}

function quoteFor(symbol) {
  return state.liveQuotes[symbol.toUpperCase()] || null;
}

function priceFor(symbol, fallback) {
  const quote = quoteFor(symbol);
  return Number.isFinite(quote?.price) ? quote.price : fallback;
}

function formatMarketValue(quote, fallbackValue, format) {
  if (!Number.isFinite(quote?.price)) return fallbackValue;
  if (format === "yield") return `${quote.price.toFixed(2)}%`;
  if (format === "money") return money(quote.price);
  return quote.price.toFixed(2);
}

function displayFeedStatus() {
  const freshness = $("#dataFreshness");
  const source = $("#chartSource");
  if (!freshness || !source) return;
  if (state.feed.error) {
    freshness.textContent = "Yahoo offline";
    source.textContent = `Yahoo unavailable: ${state.feed.error}`;
    source.classList.add("negative");
    return;
  }
  if (!state.feed.fetchedAt) {
    freshness.textContent = "Connecting to Yahoo";
    source.textContent = "Connecting to Yahoo";
    return;
  }
  const seconds = Math.max(0, Math.round((Date.now() - state.feed.fetchedAt) / 1000));
  freshness.textContent = state.aliasNotice || `Yahoo ${seconds}s ago`;
  source.textContent = `${state.aliasNotice ? `${state.aliasNotice} • ` : ""}Yahoo Finance • ${state.feed.latencyMs || "<1"}ms`;
  source.classList.remove("negative");
}

function isSignedIn() {
  return !!state.account?.email && state.sessionEmail === state.account.email;
}

function firebaseConfigEnabled() {
  const config = globalThis.newerxFirebaseConfig;
  const firebaseConfig = config?.firebaseConfig || {};
  return !!(
    config?.enabled
    && firebaseConfig.apiKey
    && firebaseConfig.projectId
    && !String(firebaseConfig.apiKey).startsWith("YOUR_")
    && !String(firebaseConfig.projectId).startsWith("YOUR_")
  );
}

function authProviderName() {
  return firebaseState.ready ? "Firebase" : "local";
}

function setAuthStatus(message, tone = "neutral") {
  const status = $("#authStatus");
  if (!status) return;
  status.textContent = message;
  status.className = `auth-status ${tone}`;
}

function setAuthMode(mode) {
  state.authMode = mode;
  $$(".auth-tab").forEach((item) => item.classList.toggle("active", item.dataset.auth === mode));
  $("#authSubmit").textContent = mode === "signup" ? `Create ${authProviderName()} account` : `Log in with ${authProviderName()}`;
  $("#nameField").parentElement.style.display = mode === "signup" ? "grid" : "none";
  $("#passwordField").autocomplete = mode === "signup" ? "new-password" : "current-password";
  if (firebaseState.ready) {
    setAuthStatus(
      mode === "signup"
        ? "Creates a Firebase Auth account. Portfolio and notes sync to Firestore when it is enabled."
        : "Logs in with Firebase Auth. Saved cloud portfolio and notes load after sign-in."
    );
    return;
  }
  setAuthStatus(firebaseState.error
    ? `Firebase unavailable: ${firebaseState.error}. Local fallback is active.`
    : "Firebase is not configured yet. Local fallback saves only in this browser.");
}

function authEmail() {
  return $("#emailField").value.trim().toLowerCase();
}

function makeSalt() {
  if (!globalThis.crypto?.getRandomValues) {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function localHashFallback(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `local-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

async function hashPassword(password, salt) {
  if (!globalThis.crypto?.subtle) return localHashFallback(`${salt}:${password}`);
  const input = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function firebaseErrorMessage(error) {
  const code = error?.code || "";
  const messages = {
    "auth/email-already-in-use": "That email already has a Firebase account. Use Log in.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/wrong-password": "Password is incorrect.",
    "auth/user-not-found": "No Firebase account exists for that email.",
    "auth/weak-password": "Use a stronger password. Firebase requires at least 6 characters.",
    "auth/network-request-failed": "Firebase network request failed. Check your connection and Firebase domain settings.",
    "permission-denied": "Firestore rules are blocking cloud sync. Publish the NewerX rules in Firebase Console > Firestore Database > Rules."
  };
  return messages[code] || error?.message || "Firebase request failed.";
}

async function initializeFirebaseAuth() {
  if (!firebaseConfigEnabled()) {
    state.authProvider = "local";
    setAuthMode(state.authMode);
    updateAccount();
    return false;
  }
  try {
    const [{ initializeApp }, authModule, firestoreModule] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js")
    ]);
    const app = initializeApp(globalThis.newerxFirebaseConfig.firebaseConfig);
    const auth = authModule.getAuth(app);
    await authModule.setPersistence(auth, authModule.browserLocalPersistence);
    firebaseState.app = app;
    firebaseState.auth = auth;
    firebaseState.db = firestoreModule.getFirestore(app);
    firebaseState.modules = { auth: authModule, firestore: firestoreModule };
    firebaseState.enabled = true;
    firebaseState.ready = true;
    firebaseState.error = null;
    state.authProvider = "firebase";
    state.firebaseReady = true;
    authModule.onAuthStateChanged(auth, async (user) => {
      state.firebaseUser = user || null;
      if (!user) {
        if (state.account?.mode === "firebase") {
          state.account = null;
          state.sessionEmail = "";
          state.firebaseDataLoaded = false;
        }
        updateAccount();
        return;
      }
      state.account = {
        email: user.email || "",
        name: user.displayName || user.email?.split("@")[0] || "Firebase user",
        uid: user.uid,
        mode: "firebase"
      };
      state.sessionEmail = state.account.email;
      await loadFirebaseUserData();
      updateAccount();
      if ($("#authView")?.classList.contains("active-view")) {
        setAuthStatus("Signed in with Firebase. Cloud portfolio and notes are connected.", "positive");
      }
    });
    setAuthMode(state.authMode);
    updateAccount();
    return true;
  } catch (error) {
    firebaseState.error = firebaseErrorMessage(error);
    state.authProvider = "local";
    state.firebaseReady = false;
    setAuthMode(state.authMode);
    updateAccount();
    return false;
  }
}

async function loadFirebaseUserData() {
  if (!firebaseState.ready || !state.firebaseUser || !firebaseState.db) return;
  try {
    const { doc, getDoc, setDoc, serverTimestamp } = firebaseState.modules.firestore;
    const ref = doc(firebaseState.db, "users", state.firebaseUser.uid);
    const snapshot = await getDoc(ref);
    if (snapshot.exists()) {
      const data = snapshot.data();
      if (Array.isArray(data.portfolio)) {
        state.portfolio = data.portfolio;
        localStorage.setItem(storageKeys.portfolio, JSON.stringify(state.portfolio));
      }
      if (data.notes && typeof data.notes === "object") {
        state.notes = data.notes;
        localStorage.setItem(storageKeys.notes, JSON.stringify(state.notes));
      }
    } else {
      await setDoc(ref, {
        email: state.account.email,
        name: state.account.name,
        portfolio: state.portfolio,
        notes: state.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }, { merge: true });
    }
    state.firebaseDataLoaded = true;
    state.firebaseSyncStatus = "Cloud sync connected";
    renderPortfolio();
    renderTerminal();
  } catch (error) {
    state.firebaseSyncStatus = `Cloud sync unavailable: ${firebaseErrorMessage(error)}`;
    if ($("#authView")?.classList.contains("active-view")) setAuthStatus(state.firebaseSyncStatus, "negative");
  }
}

async function saveFirebaseUserData() {
  if (!firebaseState.ready || !state.firebaseUser || !firebaseState.db) return;
  try {
    const { doc, setDoc, serverTimestamp } = firebaseState.modules.firestore;
    await setDoc(doc(firebaseState.db, "users", state.firebaseUser.uid), {
      email: state.account?.email || state.firebaseUser.email || "",
      name: state.account?.name || state.firebaseUser.displayName || "",
      portfolio: state.portfolio,
      notes: state.notes,
      updatedAt: serverTimestamp()
    }, { merge: true });
    state.firebaseSyncStatus = "Saved to Firebase";
  } catch (error) {
    state.firebaseSyncStatus = `Firebase save failed: ${firebaseErrorMessage(error)}`;
    if ($("#authView")?.classList.contains("active-view")) setAuthStatus(state.firebaseSyncStatus, "negative");
  }
}

function scheduleFirebaseUserDataSave() {
  if (!firebaseState.ready || !state.firebaseUser) return;
  clearTimeout(firebaseState.syncTimer);
  firebaseState.syncTimer = setTimeout(saveFirebaseUserData, 700);
}

async function createFirebaseAccount() {
  const email = authEmail();
  const password = $("#passwordField").value;
  const name = $("#nameField").value.trim() || email.split("@")[0];
  if (!email || !password) {
    setAuthStatus("Enter an email and password to create a Firebase account.", "negative");
    return;
  }
  try {
    const { createUserWithEmailAndPassword, updateProfile } = firebaseState.modules.auth;
    const credential = await createUserWithEmailAndPassword(firebaseState.auth, email, password);
    if (name) await updateProfile(credential.user, { displayName: name });
    $("#passwordField").value = "";
    setAuthStatus("Firebase account created and signed in. Portfolio and notes can sync to Firestore.", "positive");
    await loadFirebaseUserData();
  } catch (error) {
    setAuthStatus(firebaseErrorMessage(error), "negative");
  }
}

async function logInFirebaseAccount() {
  const email = authEmail();
  const password = $("#passwordField").value;
  if (!email || !password) {
    setAuthStatus("Enter your Firebase email and password.", "negative");
    return;
  }
  try {
    const { signInWithEmailAndPassword } = firebaseState.modules.auth;
    await signInWithEmailAndPassword(firebaseState.auth, email, password);
    $("#passwordField").value = "";
    setAuthStatus("Signed in with Firebase. Loading cloud data...", "positive");
  } catch (error) {
    setAuthStatus(firebaseErrorMessage(error), "negative");
  }
}

async function createLocalAccount() {
  const email = authEmail();
  const password = $("#passwordField").value;
  const name = $("#nameField").value.trim() || email.split("@")[0];
  if (!email || !password) {
    setAuthStatus("Enter an email and password to create a local account.", "negative");
    return;
  }
  if (password.length < 8) {
    setAuthStatus("Use at least 8 characters for the local password.", "negative");
    return;
  }
  const salt = makeSalt();
  const passwordHash = await hashPassword(password, salt);
  state.account = { email, name, salt, passwordHash, createdAt: Date.now(), mode: "local-only" };
  state.sessionEmail = email;
  localStorage.setItem(storageKeys.account, JSON.stringify(state.account));
  localStorage.setItem(storageKeys.session, email);
  $("#passwordField").value = "";
  updateAccount();
  setAuthStatus("Local account created and signed in. Data stays in this browser; this is not production authentication.", "positive");
}

async function logInLocalAccount() {
  const email = authEmail();
  const password = $("#passwordField").value;
  if (!state.account?.email) {
    setAuthStatus("No local account exists yet. Use Sign up first.", "negative");
    return;
  }
  if (email !== state.account.email) {
    setAuthStatus("That email does not match the local account saved in this browser.", "negative");
    return;
  }
  if (!state.account.passwordHash || !state.account.salt) {
    setAuthStatus("This older local profile has no password hash. Use Sign up to replace it.", "negative");
    return;
  }
  const passwordHash = await hashPassword(password, state.account.salt);
  if (passwordHash !== state.account.passwordHash) {
    setAuthStatus("Password does not match the saved local account.", "negative");
    return;
  }
  state.sessionEmail = email;
  localStorage.setItem(storageKeys.session, email);
  $("#passwordField").value = "";
  updateAccount();
  setAuthStatus("Signed in locally. No brokerage, server account, or money movement was touched.", "positive");
}

function signOutLocalAccount() {
  state.sessionEmail = "";
  localStorage.removeItem(storageKeys.session);
  updateAccount();
  setAuthStatus("Signed out locally. Saved notes and portfolio entries remain in this browser.", "neutral");
}

async function createAccount() {
  if (firebaseState.ready) return createFirebaseAccount();
  return createLocalAccount();
}

async function logInAccount() {
  if (firebaseState.ready) return logInFirebaseAccount();
  return logInLocalAccount();
}

async function signOutAccount() {
  if (firebaseState.ready && state.account?.mode === "firebase") {
    try {
      await firebaseState.modules.auth.signOut(firebaseState.auth);
      state.account = null;
      state.sessionEmail = "";
      state.firebaseUser = null;
      state.firebaseDataLoaded = false;
      updateAccount();
      setAuthStatus("Signed out of Firebase.", "neutral");
    } catch (error) {
      setAuthStatus(firebaseErrorMessage(error), "negative");
    }
    return;
  }
  signOutLocalAccount();
}

function renderTopTicker() {
  const track = $("#topTickerTrack");
  if (!track) return;

  const quoteItems = topTickerSymbols
    .map(resolveSymbol)
    .map((symbol) => {
      const quote = quoteFor(symbol);
      if (!Number.isFinite(quote?.price)) return null;
      const change = Number.isFinite(quote.changePercent) ? quote.changePercent : null;
      const tone = change === null ? "neutral" : change >= 0 ? "positive" : "negative";
      const signed = change !== null && change > 0 ? "+" : "";
      const changeText = change === null ? "live" : `${signed}${change.toFixed(2)}%`;
      return `
        <span class="ticker-item price ${tone}">
          <strong>${escapeHtml(symbol)}</strong>
          <span>${formatPrice(symbol, quote.price)}</span>
          <em>${changeText}</em>
        </span>
      `;
    })
    .filter(Boolean);

  const headlineItems = state.newsItems
    .slice(0, 10)
    .map((item) => `
      <a class="ticker-item headline" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">
        <strong>${escapeHtml(item.symbol || "NEWS")}</strong>
        <span>${escapeHtml(item.title)}</span>
      </a>
    `);

  const items = [...quoteItems, ...headlineItems];
  if (!items.length) {
    track.innerHTML = `<span class="ticker-item">Connecting to Yahoo market data and sourced headlines...</span>`;
    return;
  }
  track.innerHTML = [...items, ...items].join("");
}

function isIntradayRange(range) {
  return ["1m", "5m", "15m", "1h", "1D"].includes(range);
}

async function refreshQuotes() {
  const symbolList = [
    ...new Set([
      ...Object.keys(symbols),
      ...state.portfolio.map((holding) => resolveSymbol(holding.symbol)),
      ...state.matrixSymbols.map(resolveSymbol),
      ...macroOverview.map((item) => item.yahooSymbol),
      ...topTickerSymbols.map(resolveSymbol),
      state.symbol
    ])
  ].join(",");
  try {
    const data = await fetchJsonWithTimeout(`${dataOrigin}/api/quotes?symbols=${encodeURIComponent(symbolList)}`, 1800);
    (data.quotes || []).forEach((quote) => {
      if (!quote.error && Number.isFinite(quote.price)) state.liveQuotes[quote.symbol] = quote;
    });
    const failed = (data.quotes || []).filter((quote) => quote.error);
    const good = (data.quotes || []).filter((quote) => !quote.error && Number.isFinite(quote.price));
    state.feed = {
      source: data.source || "Yahoo Finance",
      fetchedAt: Date.now(),
      latencyMs: data.latencyMs,
      error: good.length ? null : state.feed.error,
      quoteError: failed.length === data.quotes?.length ? failed[0]?.error : null
    };
  } catch (error) {
    state.feed = { ...state.feed, quoteError: error.name === "AbortError" ? "Quote refresh timed out" : error.message };
  }
  displayFeedStatus();
  refreshVisibleData();
}

function storeChartPayload(data, requestedSymbol, range) {
  const resolvedSymbol = data.symbol || resolveSymbol(requestedSymbol);
  state.liveCharts[chartKey(resolvedSymbol, range)] = data;
  state.liveCharts[chartKey(requestedSymbol, range)] = data;
  if (!isIntradayRange(range)) return;
  state.liveQuotes[resolvedSymbol] = {
    symbol: resolvedSymbol,
    name: data.meta?.name || resolvedSymbol,
    price: data.meta?.price,
    previousClose: data.meta?.previousClose,
    change: Number.isFinite(data.meta?.price) && Number.isFinite(data.meta?.previousClose) ? data.meta.price - data.meta.previousClose : 0,
    changePercent: data.meta?.previousClose ? ((data.meta.price - data.meta.previousClose) / data.meta.previousClose) * 100 : 0,
    volume: data.meta?.volume,
    dayHigh: data.meta?.dayHigh,
    dayLow: data.meta?.dayLow,
    currency: data.meta?.currency,
    exchange: data.meta?.exchange,
    instrumentType: data.meta?.instrumentType,
    marketTime: data.meta?.marketTime,
    fetchedAt: data.fetchedAt,
    latencyMs: data.latencyMs,
    source: "Yahoo Finance"
  };
}

async function refreshChart(symbol = state.symbol, range = state.range, options = {}) {
  let ok = false;
  try {
    const data = await fetchJsonWithTimeout(`${dataOrigin}/api/chart?symbol=${encodeURIComponent(symbol)}&range=${encodeURIComponent(range)}`, 3200);
    if (Array.isArray(data.candles) && data.candles.length > 3) {
      storeChartPayload(data, symbol, range);
      state.feed = { ...state.feed, source: "Yahoo Finance", fetchedAt: Date.now(), latencyMs: data.latencyMs, error: null };
      ok = true;
    }
  } catch (error) {
    state.feed = { ...state.feed, error: error.name === "AbortError" ? "Timed out under 1s" : error.message };
  }
  displayFeedStatus();
  if (options.render !== false) refreshVisibleData();
  return ok;
}

function researchSymbols() {
  return [
    ...new Set([
      ...Object.keys(symbols),
      ...state.portfolio.map((holding) => resolveSymbol(holding.symbol)),
      ...state.matrixSymbols.map(resolveSymbol),
      state.symbol,
      resolveSymbol($("#scanSymbol")?.value || "AAPL")
    ])
  ];
}

function newsSymbols() {
  const raw = $("#newsSymbol")?.value || "";
  const typed = raw.split(",").map((item) => resolveSymbol(item.trim())).filter(Boolean);
  return [
    ...new Set([
      ...typed,
      state.symbol,
      "QQQ",
      "SPY",
      ...state.matrixSymbols.map(resolveSymbol),
      ...Object.keys(symbols).slice(0, 5)
    ])
  ].slice(0, 8);
}

async function refreshNews(options = {}) {
  const symbolsForNews = newsSymbols();
  try {
    const data = await fetchJsonWithTimeout(`${dataOrigin}/api/news?symbols=${encodeURIComponent(symbolsForNews.join(","))}`, 5200);
    const nextItems = Array.isArray(data.items) ? data.items : [];
    state.newsErrors = Array.isArray(data.errors) ? data.errors : [];
    if (nextItems.length) {
      state.newsItems = nextItems;
      state.newsFetchedAt = data.fetchedAt || Date.now();
      state.newsLatencyMs = data.latencyMs || null;
      state.newsStale = false;
      localStorage.setItem(storageKeys.news, JSON.stringify({ fetchedAt: state.newsFetchedAt, items: state.newsItems }));
    } else if (state.newsItems.length) {
      state.newsStale = true;
    } else {
      state.newsItems = [];
      state.newsFetchedAt = data.fetchedAt || Date.now();
      state.newsLatencyMs = data.latencyMs || null;
      state.newsStale = false;
    }
  } catch (error) {
    state.newsErrors = [{ symbol: "NEWS", error: error.name === "AbortError" ? "News refresh timed out" : error.message }];
    if (state.newsItems.length) state.newsStale = true;
  }
  if (options.render !== false) {
    renderNewsPage();
    renderTopTicker();
    if ($("#terminalView")?.classList.contains("active-view")) renderTerminal();
  }
}

async function refreshChartBatch(symbolList, range, options = {}) {
  const requested = [...new Set(symbolList.map(resolveSymbol))].slice(0, 18);
  if (!requested.length) return [];
  try {
    const data = await fetchJsonWithTimeout(`${dataOrigin}/api/charts?symbols=${encodeURIComponent(requested.join(","))}&range=${encodeURIComponent(range)}`, 4200);
    const good = (data.charts || []).filter((chart) => Array.isArray(chart.candles) && chart.candles.length > 3 && !chart.error);
    good.forEach((chart) => storeChartPayload(chart, chart.requestedSymbol || chart.symbol, range));
    if (good.length) {
      state.feed = { ...state.feed, source: "Yahoo Finance", fetchedAt: Date.now(), latencyMs: data.latencyMs, error: null };
    }
    if (options.render !== false) refreshVisibleData();
    return good;
  } catch (error) {
    state.feed = { ...state.feed, error: error.name === "AbortError" ? "Batch chart refresh timed out" : error.message };
    displayFeedStatus();
    return [];
  }
}

async function refreshWorldActivity(options = {}) {
  try {
    const data = await fetchJsonWithTimeout(`${dataOrigin}/api/world-activity`, 18000);
    state.worldItems = Array.isArray(data.items) ? data.items : [];
    state.worldCategories = Array.isArray(data.categories) ? data.categories : [];
    state.worldFetchedAt = data.fetchedAt || Date.now();
    state.worldLatencyMs = data.latencyMs || null;
    state.worldError = data.error || null;
  } catch (error) {
    state.worldError = error.name === "AbortError" ? "GDELT request timed out" : error.message;
  }
  if (options.render !== false) renderWorldActivity();
}

async function refreshWorldOutline(options = {}) {
  try {
    const data = await fetchJsonWithTimeout(`${dataOrigin}/api/world-outline`, 16000);
    state.worldOutline = Array.isArray(data.countries) ? data.countries : [];
    state.worldOutlineSource = data.source || "";
    state.worldOutlineError = data.error || null;
  } catch (error) {
    state.worldOutlineError = error.name === "AbortError" ? "World outline request timed out" : error.message;
  }
  if (options.render !== false) renderWorldActivity();
}

function ema(values, period) {
  const multiplier = 2 / (period + 1);
  const result = [];
  let previous = values[0];
  values.forEach((value, index) => {
    previous = index === 0 ? value : value * multiplier + previous * (1 - multiplier);
    result.push(previous);
  });
  return result;
}

function rollingStats(values, period) {
  return values.map((value, index) => {
    const start = Math.max(0, index - period + 1);
    const slice = values.slice(start, index + 1);
    const mean = slice.reduce((sum, item) => sum + item, 0) / slice.length;
    const variance = slice.reduce((sum, item) => sum + (item - mean) ** 2, 0) / slice.length;
    return { mean, upper: mean + Math.sqrt(variance) * 2, lower: mean - Math.sqrt(variance) * 2 };
  });
}

function calculateRsi(values, period = 14) {
  let gains = 0;
  let losses = 0;
  const start = Math.max(1, values.length - period);
  for (let index = start; index < values.length; index += 1) {
    const change = values[index] - values[index - 1];
    if (change >= 0) gains += change;
    else losses += Math.abs(change);
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

function calculateVwap(candles) {
  let cumulativePriceVolume = 0;
  let cumulativeVolume = 0;
  return candles.map((candle) => {
    const typical = (candle.high + candle.low + candle.close) / 3;
    const volume = Math.max(1, candle.volume || 1);
    cumulativePriceVolume += typical * volume;
    cumulativeVolume += volume;
    return cumulativePriceVolume / cumulativeVolume;
  });
}

function calculateAtr(candles, period = 14) {
  const ranges = candles.map((candle, index) => {
    const previousClose = candles[index - 1]?.close ?? candle.close;
    return Math.max(candle.high - candle.low, Math.abs(candle.high - previousClose), Math.abs(candle.low - previousClose));
  });
  const start = Math.max(0, ranges.length - period);
  const slice = ranges.slice(start);
  return slice.reduce((sum, value) => sum + value, 0) / Math.max(1, slice.length);
}

function calculateMacd(values) {
  const fast = ema(values, 12);
  const slow = ema(values, 26);
  const line = values.map((_, index) => fast[index] - slow[index]);
  const signal = ema(line, 9);
  const histogram = line.map((value, index) => value - signal[index]);
  return { line, signal, histogram };
}

function supportResistance(candles) {
  const recent = candles.slice(-Math.min(80, candles.length));
  const latest = recent.at(-1)?.close || candles.at(-1)?.close || 0;
  const lows = recent.map((candle) => candle.low).sort((a, b) => a - b);
  const highs = recent.map((candle) => candle.high).sort((a, b) => a - b);
  const support = lows.findLast((value) => value < latest) || lows[0] || latest;
  const resistance = highs.find((value) => value > latest) || highs.at(-1) || latest;
  const pivot = (recent.at(-1).high + recent.at(-1).low + recent.at(-1).close) / 3;
  return { support, resistance, pivot };
}

function quantAnalysis(candles) {
  const closes = candles.map((candle) => candle.close);
  const shortEma = ema(closes, 12);
  const longEma = ema(closes, 26);
  const latest = closes.at(-1);
  const start = closes[0];
  const momentum = ((latest - start) / start) * 100;
  const returns = closes.slice(1).map((close, index) => (close - closes[index]) / closes[index]);
  const averageReturn = returns.reduce((sum, item) => sum + item, 0) / returns.length;
  const variance = returns.reduce((sum, item) => sum + (item - averageReturn) ** 2, 0) / returns.length;
  const volatility = Math.sqrt(variance) * Math.sqrt(252) * 100;
  const rsi = calculateRsi(closes);
  const macd = calculateMacd(closes);
  const atr = calculateAtr(candles);
  const vwap = calculateVwap(candles);
  const levels = supportResistance(candles);
  const trendScore = shortEma.at(-1) > longEma.at(-1) ? 18 : -18;
  const momentumScore = Math.max(-20, Math.min(20, momentum * 1.8));
  const rsiScore = rsi > 70 ? -8 : rsi < 30 ? 10 : (rsi - 50) * 0.25;
  const vwapScore = closes.at(-1) >= vwap.at(-1) ? 6 : -6;
  const macdScore = macd.histogram.at(-1) >= 0 ? 6 : -6;

  return {
    latest,
    rsi,
    volatility,
    momentum,
    atr,
    macd,
    vwap,
    levels,
    ema12: shortEma,
    ema26: longEma,
    bands: rollingStats(closes, 20),
    score: trendScore + momentumScore + rsiScore + vwapScore + macdScore
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function ageMinutes(value) {
  if (!value) return Infinity;
  const date = new Date(value);
  const time = Number.isNaN(date.getTime()) ? Number(value) : date.getTime();
  return Number.isFinite(time) ? Math.max(0, (Date.now() - time) / 60000) : Infinity;
}

function scoreHeadlineText(text) {
  const bullish = [
    /\b(beat|beats|beating|raised|raises|upgrade|upgraded|record|surge|surges|jump|jumps|rally|rallies|approval|approved|deal|contract|expands|growth|profit|profits)\b/i,
    /\b(strong demand|above estimates|price target raised|buy rating|outperform|partnership)\b/i
  ];
  const bearish = [
    /\b(miss|misses|missed|cut|cuts|downgrade|downgraded|probe|lawsuit|recall|fall|falls|drop|drops|slump|plunge|warning|warns|loss|losses)\b/i,
    /\b(lower guidance|price target cut|sell rating|underperform|antitrust|investigation)\b/i
  ];
  const macroRisk = [
    /\b(tariff|sanction|war|conflict|strike|shutdown|inflation|rates?|oil spike|supply chain|export control)\b/i
  ];
  const tags = [];
  let score = 0;
  bullish.forEach((rule) => {
    if (rule.test(text)) {
      score += 2.2;
      tags.push("constructive keyword");
    }
  });
  bearish.forEach((rule) => {
    if (rule.test(text)) {
      score -= 2.6;
      tags.push("caution keyword");
    }
  });
  macroRisk.forEach((rule) => {
    if (rule.test(text)) {
      score -= 1.4;
      tags.push("macro risk keyword");
    }
  });
  return { score, tags: [...new Set(tags)] };
}

function newsAnalysis(symbol) {
  const resolved = resolveSymbol(symbol);
  const directItems = state.newsItems
    .filter((item) => item.symbol === resolved || ["QQQ", "SPY"].includes(item.symbol))
    .slice(0, 4);
  const selected = directItems.length ? directItems : state.newsItems.slice(0, 4);
  const fallbackMarketRead = !directItems.length && selected.length > 0;
  const scored = selected.map((item) => {
    const text = `${item.title || ""} ${item.summary || ""}`;
    const match = scoreHeadlineText(text);
    const weight = fallbackMarketRead ? 0.25 : item.symbol === resolved ? 1 : 0.45;
    const ruleTags = fallbackMarketRead ? [...match.tags, "broad sourced fallback"] : match.tags;
    return { ...item, ruleScore: match.score * weight, ruleTags };
  });
  const rawScore = scored.reduce((sum, item) => sum + item.ruleScore, 0);
  const stalePenalty = state.newsStale ? 0.45 : ageMinutes(state.newsFetchedAt) > 90 ? 0.65 : 1;
  const score = clamp(rawScore * stalePenalty, -10, 10);
  const tags = [...new Set(scored.flatMap((item) => item.ruleTags || []))];
  return {
    selected: scored,
    score,
    tags,
    source: selected.length ? (fallbackMarketRead ? "broad sourced fallback" : state.newsStale ? "cached" : "sourced") : "offline"
  };
}

function worldRiskAnalysis() {
  if (!state.worldItems.length && !state.worldCategories.length) {
    return { score: 0, source: "offline", label: "GDELT waiting", riskCount: 0 };
  }
  const counts = Object.fromEntries(state.worldCategories.map((category) => [category.id, category.count || 0]));
  const riskCount = (counts.conflict || 0) + (counts.tariff || 0) + (counts.unrest || 0) + (counts.energy || 0) + (counts.disaster || 0);
  const policyOffset = Math.min(3, (counts.policy || 0) / 80);
  const score = clamp(-(counts.conflict || 0) * 0.055 - (counts.tariff || 0) * 0.16 - (counts.unrest || 0) * 0.1 - (counts.energy || 0) * 0.09 - (counts.disaster || 0) * 0.12 + policyOffset, -10, 3);
  return {
    score,
    source: state.worldError ? "cached/error" : "sourced",
    label: `${riskCount} risk-tagged reports`,
    riskCount
  };
}

function modelDataQuality(symbol, candles, quote) {
  let score = 100;
  const chartPayload = state.liveCharts[chartKey(resolveSymbol(symbol), state.range)] || state.liveCharts[chartKey(symbol, state.range)];
  if (candles.length < 40) score -= 22;
  if (!quote || !Number.isFinite(quote.price)) score -= 18;
  if (ageMinutes(quote?.fetchedAt) > 3 && isIntradayRange(state.range)) score -= 10;
  if (ageMinutes(chartPayload?.fetchedAt) > 3 && isIntradayRange(state.range)) score -= 12;
  if (!state.newsItems.length) score -= 8;
  if (state.newsStale) score -= 6;
  if (!state.worldItems.length) score -= 7;
  if (state.feed.error || state.feed.quoteError) score -= 8;
  return clamp(Math.round(score), 35, 100);
}

function combinedSignal(symbol, candles) {
  const quant = quantAnalysis(candles);
  const news = newsAnalysis(symbol);
  const world = worldRiskAnalysis();
  const rawScore = 50 + quant.score + news.score;
  const confidence = Math.round(Math.max(8, Math.min(94, rawScore)));
  return {
    quant,
    news,
    world,
    confidence,
    direction: confidence >= 54 ? "Up bias" : confidence <= 46 ? "Down bias" : "No edge",
    tone: "Offline"
  };
}

function predictionModel(symbol, candles) {
  const signal = combinedSignal(symbol, candles);
  const quote = quoteFor(symbol);
  const volumeBoost = quote?.volume ? Math.min(12, Math.log10(Math.max(quote.volume, 1)) - 5) : 0;
  if (Number.isFinite(quote?.changePercent)) signal.quant.momentum = quote.changePercent;
  const technicalScore = signal.quant.score;
  const momentumScore = Math.max(-14, Math.min(14, signal.quant.momentum * 1.4));
  const riskScore = Math.max(-12, Math.min(8, 8 - signal.quant.volatility * 0.35));
  const macroChanges = macroOverview.map((item) => quoteFor(item.yahooSymbol)?.changePercent).filter(Number.isFinite);
  const macroScore = macroChanges.length ? macroChanges.reduce((sum, item) => sum + item, 0) / macroChanges.length : 0;
  const dataQuality = modelDataQuality(symbol, candles, quote);
  const raw = 50
    + technicalScore * 0.34
    + momentumScore * 0.2
    + volumeBoost
    + riskScore
    + macroScore * 0.35
    + signal.news.score
    + signal.world.score;
  const qualityAdjusted = 50 + (raw - 50) * (dataQuality / 100);
  const confidence = Math.round(Math.max(5, Math.min(95, qualityAdjusted)));
  const direction = confidence >= 56 ? "Up bias" : confidence <= 44 ? "Down bias" : "No edge";
  const factors = [
    { label: "Technical", value: technicalScore, weight: "Yahoo candles" },
    { label: "Momentum", value: momentumScore, weight: "Yahoo quote" },
    { label: "Volume", value: volumeBoost, weight: quote?.volume ? "Yahoo quote" : "waiting" },
    { label: "Risk", value: riskScore, weight: "volatility" },
    { label: "Macro", value: macroScore, weight: macroChanges.length ? "Yahoo overlay" : "waiting" },
    { label: "Headlines", value: signal.news.source === "offline" ? null : signal.news.score, weight: signal.news.tags.length ? signal.news.tags.slice(0, 2).join(", ") : signal.news.source },
    { label: "World risk", value: signal.world.source === "offline" ? null : signal.world.score, weight: signal.world.label },
    { label: "Data quality", value: (dataQuality - 50) / 5, weight: `${dataQuality}/100 freshness` }
  ];
  return { ...signal, confidence, direction, factors, dataQuality, rawScore: raw };
}

function forecastHorizons(symbol, candles) {
  const model = predictionModel(symbol, candles);
  const latest = priceFor(symbol, model.quant.latest);
  const vol = Math.max(0.012, model.quant.volatility / 100);
  const edge = (model.confidence - 50) / 100;
  const rows = [
    ["Next 30m", 0.08, "intraday"],
    ["Today", 0.18, "session"],
    ["5 days", 0.42, "swing"],
    ["1 month", 0.82, "position"]
  ];
  return rows.map(([label, scale, mode]) => {
    const target = latest * (1 + edge * scale);
    const band = latest * vol * scale * 0.6;
    const low = target - band;
    const high = target + band;
    return { label, mode, target, low, high, confidence: Math.round(Math.max(5, Math.min(94, model.confidence - scale * 8))) };
  });
}

function drawChart() {
  const canvas = $("#priceChart");
  const ctx = canvas.getContext("2d");
  const frame = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(frame.width * ratio);
  canvas.height = Math.round(frame.height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

  const width = frame.width;
  const height = frame.height;
  const pad = { top: 24, right: 68, bottom: $("#toggleVolume").checked ? 106 : 42, left: 42 };
  const allCandles = state.chart;
  if (!allCandles.length) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#050908";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#94aba2";
    ctx.font = "16px system-ui";
    ctx.fillText("Waiting for Yahoo market data...", 28, 46);
    return;
  }
  const windowed = viewportSlice(allCandles, state.chartViewport, 12);
  state.chartViewport = windowed.viewport;
  canvas.dataset.viewport = `${windowed.viewport.start}-${windowed.viewport.end}/${allCandles.length}`;
  const candles = windowed.candles;
  const signal = combinedSignal(state.symbol, allCandles);
  const values = candles.flatMap((candle) => [candle.high, candle.low]);
  const maxPrice = Math.max(...values) * 1.012;
  const minPrice = Math.min(...values) * 0.988;
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const xStep = plotWidth / Math.max(1, candles.length - 1);
  const y = (price) => pad.top + ((maxPrice - price) / (maxPrice - minPrice)) * plotHeight;
  const x = (index) => pad.left + index * xStep;
  const visibleIndicator = (values) => values.slice(windowed.viewport.start, windowed.viewport.end + 1);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#07100e";
  ctx.fillRect(0, 0, width, height);

  if ($("#toggleGrid").checked) {
    ctx.strokeStyle = "rgba(255,255,255,.075)";
    ctx.lineWidth = 1;
    for (let line = 0; line <= 5; line += 1) {
      const gy = pad.top + (plotHeight / 5) * line;
      const price = maxPrice - ((maxPrice - minPrice) / 5) * line;
      ctx.beginPath();
      ctx.moveTo(pad.left, gy);
      ctx.lineTo(width - pad.right, gy);
      ctx.stroke();
      ctx.fillStyle = "#89a199";
      ctx.font = "12px system-ui";
      ctx.fillText(price.toFixed(2), width - pad.right + 10, gy + 4);
    }
  }

  if ($("#toggleBollinger").checked) {
    const visibleBands = visibleIndicator(signal.quant.bands);
    ctx.beginPath();
    visibleBands.forEach((band, index) => {
      const pointX = x(index);
      const pointY = y(band.upper);
      if (index === 0) ctx.moveTo(pointX, pointY);
      else ctx.lineTo(pointX, pointY);
    });
    [...visibleBands].reverse().forEach((band, reverseIndex) => {
      const index = visibleBands.length - 1 - reverseIndex;
      ctx.lineTo(x(index), y(band.lower));
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(100,214,255,.08)";
    ctx.fill();
  }

  if ($("#toggleLevels").checked) {
    const levels = [
      ["R", signal.quant.levels.resistance, "rgba(255,107,138,.72)"],
      ["P", signal.quant.levels.pivot, "rgba(242,201,109,.65)"],
      ["S", signal.quant.levels.support, "rgba(79,240,161,.72)"]
    ];
    ctx.font = "12px system-ui";
    levels.forEach(([label, price, color]) => {
      const levelY = y(price);
      ctx.setLineDash([7, 7]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, levelY);
      ctx.lineTo(width - pad.right, levelY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.fillText(`${label} ${formatPrice(state.symbol, price)}`, pad.left + 8, levelY - 6);
    });
  }

  candles.forEach((candle, index) => {
    const candleX = x(index);
    const up = candle.close >= candle.open;
    const color = up ? "#4ff0a1" : "#ff6b8a";
    const candleWidth = Math.max(3, Math.min(10, xStep * 0.58));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(candleX, y(candle.high));
    ctx.lineTo(candleX, y(candle.low));
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(
      candleX - candleWidth / 2,
      Math.min(y(candle.open), y(candle.close)),
      candleWidth,
      Math.max(2, Math.abs(y(candle.open) - y(candle.close)))
    );
  });

  if ($("#toggleEma").checked) {
    drawLine(ctx, visibleIndicator(signal.quant.ema12), x, y, "#f2c96d", 2);
    drawLine(ctx, visibleIndicator(signal.quant.ema26), x, y, "#64d6ff", 2);
  }

  if ($("#toggleVwap").checked) {
    drawLine(ctx, visibleIndicator(signal.quant.vwap), x, y, "#ffffff", 1.6, [4, 4]);
  }

  if ($("#toggleVolume").checked) {
    const maxVolume = Math.max(...candles.map((candle) => candle.volume));
    const volumeTop = height - 84;
    const volumeHeight = 56;
    candles.forEach((candle, index) => {
      const barHeight = (candle.volume / maxVolume) * volumeHeight;
      ctx.fillStyle = candle.close >= candle.open ? "rgba(79,240,161,.28)" : "rgba(255,107,138,.24)";
      ctx.fillRect(x(index) - Math.max(2, xStep * 0.28), volumeTop + volumeHeight - barHeight, Math.max(2, xStep * 0.56), barHeight);
    });
    ctx.fillStyle = "#89a199";
    ctx.font = "12px system-ui";
    ctx.fillText("Volume", pad.left, volumeTop - 8);
  }

  if (state.pointerIndex !== null) {
    const globalIndex = Math.max(windowed.viewport.start, Math.min(windowed.viewport.end, state.pointerIndex));
    const index = globalIndex - windowed.viewport.start;
    const candle = allCandles[globalIndex];
    ctx.strokeStyle = "rgba(237,247,242,.28)";
    ctx.beginPath();
    ctx.moveTo(x(index), pad.top);
    ctx.lineTo(x(index), height - pad.bottom + 26);
    ctx.stroke();
    updateTooltip(candle, x(index), y(candle.close));
  }
}

function drawLine(ctx, values, x, y, color, lineWidth, dash = []) {
  ctx.beginPath();
  values.forEach((value, index) => {
    if (index === 0) ctx.moveTo(x(index), y(value));
    else ctx.lineTo(x(index), y(value));
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function updateTooltip(candle, x, y) {
  const tooltip = $("#chartTooltip");
  const label = candle.time
    ? new Date(candle.time).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : `Day ${candle.day + 1}`;
  tooltip.hidden = false;
  tooltip.style.left = `${Math.min(x + 12, $("#priceChart").clientWidth - 178)}px`;
  tooltip.style.top = `${Math.max(14, y - 58)}px`;
  tooltip.innerHTML = `
    <strong>${label}</strong><br>
    Open ${formatPrice(state.symbol, candle.open)}<br>
    High ${formatPrice(state.symbol, candle.high)}<br>
    Low ${formatPrice(state.symbol, candle.low)}<br>
    Close ${formatPrice(state.symbol, candle.close)}
  `;
}

function renderTerminal() {
  state.chart = getLiveSeries(state.symbol, state.range);
  if (!state.chart.length) {
    const profile = profileFor(state.symbol);
    $("#chartTitle").textContent = `${state.symbol} ${profile.name} Chart`;
    $("#directionLabel").textContent = "Waiting";
    $("#confidenceLabel").textContent = "Yahoo data required";
    $("#signalGauge").textContent = "--";
    $("#signalGauge").style.setProperty("--score", 0);
    $("#signalSummary").textContent = "No quant output is shown until Yahoo candles load for this exact symbol and timeframe.";
    $("#rsiMetric").textContent = "--";
    $("#trendMetric").textContent = "--";
    $("#volMetric").textContent = "--";
    $("#newsMetric").textContent = state.newsItems.length ? "Sourced" : "Offline";
    $("#marketPulse").textContent = "Waiting";
    renderNews(newsAnalysis(state.symbol).selected);
    $("#scenarioRows").innerHTML = "";
    $("#factorStack").innerHTML = "";
    $("#forecastTable").innerHTML = "";
    $("#technicalSummary").innerHTML = "";
    $("#tradePlan").innerHTML = "";
    $("#quoteDetails").innerHTML = "";
    drawChart();
    return;
  }
  const signal = predictionModel(state.symbol, state.chart);
  const profile = profileFor(state.symbol);
  const quote = quoteFor(state.symbol);
  if (quote?.price) signal.quant.latest = quote.price;
  $("#chartTitle").textContent = `${state.symbol} ${profile.name} Chart`;
  $("#directionLabel").textContent = signal.direction;
  $("#confidenceLabel").textContent = `Model score ${signal.confidence}/100`;
  $("#signalGauge").textContent = signal.confidence;
  $("#signalGauge").style.setProperty("--score", signal.confidence);
  $("#signalSummary").textContent = signal.direction === "Up bias"
    ? `${profile.sector} factors lean constructive after Yahoo candles, sourced headline rules, GDELT global risk, and data freshness checks.`
    : signal.direction === "Down bias"
      ? `Yahoo price action, volatility, headline rules, or global risk factors lean cautious. Risk control should come first.`
      : `The setup is balanced. The sourced inputs do not create a strong directional edge yet.`;
  $("#rsiMetric").textContent = Math.round(signal.quant.rsi);
  $("#trendMetric").textContent = signal.quant.ema12.at(-1) > signal.quant.ema26.at(-1) ? "Bullish" : "Bearish";
  $("#volMetric").textContent = `${Math.round(signal.quant.volatility)}%`;
  $("#newsMetric").textContent = signal.news.source === "offline" ? "Offline" : `${signal.news.score >= 0 ? "+" : ""}${signal.news.score.toFixed(1)}`;
  $("#marketPulse").textContent = signal.confidence >= 54 ? "Constructive" : signal.confidence <= 46 ? "Cautious" : "Mixed";
  displayFeedStatus();
  renderNews(signal.news.selected);
  renderScenario(signal);
  renderFactorStack(signal);
  renderForecastTable(state.symbol, state.chart);
  renderQuoteDetails(state.symbol, signal);
  renderTechnicalSummary(state.symbol, signal);
  renderTradePlan(state.symbol, signal);
  renderCatalysts(state.symbol);
  $("#thesisNotes").value = state.notes[state.symbol] || "";
  drawChart();
}

function renderNews(items) {
  if (!items.length) {
    $("#newsFeed").innerHTML = `
      <article class="news-card">
        <strong>No sourced headlines for this symbol yet</strong>
        <p>NewerX will not invent market news. Open the News page or refresh the feed to pull sourced Yahoo Finance RSS headlines.</p>
        <div class="news-meta"><span>source</span><span>${state.newsErrors.length ? "error" : "waiting"}</span></div>
      </article>
    `;
    return;
  }
  $("#newsFeed").innerHTML = items
    .map((item) => `
        <article class="news-card">
          <strong>${escapeHtml(item.title)}</strong>
          <p>${escapeHtml(item.summary || "Open the source link for the full article.")}</p>
          <div class="news-meta">
            <span>${escapeHtml(item.symbol)} • ${escapeHtml(item.source)}</span>
            <a href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">${newsTime(item.publishedAt)}</a>
          </div>
        </article>
      `)
    .join("");
}

function renderNewsPage() {
  const status = $("#newsStatus");
  const updated = $("#newsUpdated");
  const feed = $("#newsPageFeed");
  const summary = $("#newsSummary");
  const filterRow = $("#newsFilterRow");
  if (!status || !updated || !feed || !summary || !filterRow) return;
  const errorText = state.newsErrors.map((item) => `${item.symbol}: ${item.error}`).join(" • ");
  const counts = state.newsItems.reduce((map, item) => {
    map[item.symbol] = (map[item.symbol] || 0) + 1;
    return map;
  }, {});
  const symbolsWithNews = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
  if (state.newsFilter !== "ALL" && !counts[state.newsFilter]) state.newsFilter = "ALL";
  const visibleItems = state.newsFilter === "ALL"
    ? state.newsItems
    : state.newsItems.filter((item) => item.symbol === state.newsFilter);
  status.textContent = state.newsItems.length
    ? `${state.newsStale ? "Cached " : ""}Yahoo Finance RSS • ${state.newsItems.length} sourced headlines`
    : errorText || "Waiting for Yahoo Finance RSS";
  status.classList.toggle("negative", !state.newsItems.length && state.newsErrors.length > 0);
  updated.textContent = state.newsFetchedAt ? `${state.newsStale ? "Cached" : "Updated"} ${newsTime(state.newsFetchedAt)}` : "Waiting";
  const activeNewsSignal = newsAnalysis(state.symbol);
  summary.innerHTML = [
    ["Headlines", state.newsItems.length],
    ["Symbols", symbolsWithNews.length],
    ["Rule score", `${activeNewsSignal.score >= 0 ? "+" : ""}${activeNewsSignal.score.toFixed(1)}`],
    ["Active filter", state.newsFilter === "ALL" ? "All" : state.newsFilter],
    ["Errors", state.newsErrors.length],
    ["Cache", state.newsStale ? "Using last sourced feed" : "Live request"]
  ]
    .map(([label, value]) => `<article class="diagnostic-card"><span>${label}</span><strong>${value}</strong></article>`)
    .join("");
  filterRow.innerHTML = [
    `<button class="filter-chip ${state.newsFilter === "ALL" ? "active" : ""}" data-news-filter="ALL" type="button">All ${state.newsItems.length}</button>`,
    ...symbolsWithNews.map((symbol) => `<button class="filter-chip ${state.newsFilter === symbol ? "active" : ""}" data-news-filter="${escapeHtml(symbol)}" type="button">${escapeHtml(symbol)} ${counts[symbol]}</button>`)
  ].join("");
  if (!state.newsItems.length) {
    feed.innerHTML = `
      <article class="news-card">
        <strong>No incoming headlines loaded</strong>
        <p>${escapeHtml(errorText || "Refresh the feed to request current sourced headlines. Nothing is displayed unless it comes from the news endpoint.")}</p>
        <div class="news-meta"><span>source</span><span>${state.newsErrors.length ? "error" : "waiting"}</span></div>
      </article>
    `;
    return;
  }
  feed.innerHTML = visibleItems
    .map((item) => `
      <article class="news-card news-page-card">
        <div>
          <span class="eyebrow">${escapeHtml(item.symbol)} • ${escapeHtml(item.source)}</span>
          <strong>${escapeHtml(item.title)}</strong>
          <p>${escapeHtml(item.summary || "Summary unavailable from source.")}</p>
        </div>
        <div class="news-meta">
          <span>${newsTime(item.publishedAt)}</span>
          <a href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">Open source</a>
        </div>
      </article>
    `)
    .join("");
}

function activityTime(value) {
  if (!value) return "Time unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function worldCategory(categoryId) {
  return state.worldCategories.find((category) => category.id === categoryId)
    || { id: categoryId, label: categoryId, color: "#f2f6f3", count: 0 };
}

function visibleWorldItems() {
  return state.worldFilter === "all"
    ? state.worldItems
    : state.worldItems.filter((item) => item.category === state.worldFilter);
}

function projectWorld(lon, lat, width, height) {
  const x = ((lon + 180) / 360) * width;
  const y = ((90 - lat) / 180) * height;
  return { x, y };
}

function drawWorldLand(ctx, width, height) {
  if (!state.worldOutline.length) {
    ctx.fillStyle = "rgba(149, 165, 170, 0.8)";
    ctx.font = "13px system-ui";
    ctx.fillText(state.worldOutlineError ? "World outline unavailable" : "Loading Natural Earth basemap...", 24, height - 24);
    return;
  }

  ctx.save();
  ctx.fillStyle = "rgba(224, 235, 229, 0.105)";
  ctx.strokeStyle = "rgba(228, 239, 234, 0.19)";
  ctx.lineWidth = 0.75;
  state.worldOutline.forEach((country) => {
    ctx.beginPath();
    country.rings.forEach((ring) => {
      ring.forEach(([lon, lat], index) => {
        const point = projectWorld(lon, lat, width, height);
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
    });
    ctx.fill("evenodd");
    ctx.stroke();
  });
  ctx.restore();
}

function drawWorldMap() {
  const canvas = $("#worldMapCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const frame = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(frame.width * ratio);
  canvas.height = Math.round(frame.height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const width = frame.width;
  const height = frame.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#061013";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(255,255,255,.07)";
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = projectWorld(lon, 0, width, height).x;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = projectWorld(0, lat, width, height).y;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  drawWorldLand(ctx, width, height);

  const items = visibleWorldItems();
  if (!items.length) {
    ctx.fillStyle = "#95a5aa";
    ctx.font = "15px system-ui";
    ctx.fillText(state.worldError ? `GDELT unavailable: ${state.worldError}` : "Waiting for GDELT geocoded activity...", 24, 34);
    return;
  }

  items.forEach((item) => {
    const point = projectWorld(item.lon, item.lat, width, height);
    const category = worldCategory(item.category);
    const radius = Math.max(4, Math.min(15, 4 + Math.sqrt(item.mentions || 1)));
    ctx.beginPath();
    ctx.fillStyle = `${category.color}33`;
    ctx.arc(point.x, point.y, radius * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.fillStyle = category.color;
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(6,16,19,.85)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  if (state.worldPointer) {
    const item = state.worldPointer;
    const point = projectWorld(item.lon, item.lat, width, height);
    ctx.beginPath();
    ctx.strokeStyle = "#f2f6f3";
    ctx.lineWidth = 2;
    ctx.arc(point.x, point.y, 18, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function nearestWorldItem(event) {
  const canvas = $("#worldMapCanvas");
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  let nearest = null;
  let nearestDistance = Infinity;
  visibleWorldItems().forEach((item) => {
    const point = projectWorld(item.lon, item.lat, rect.width, rect.height);
    const distance = Math.hypot(point.x - x, point.y - y);
    if (distance < nearestDistance) {
      nearest = item;
      nearestDistance = distance;
    }
  });
  return nearestDistance <= 28 ? nearest : null;
}

function updateWorldTooltip(item, event) {
  const tooltip = $("#worldMapTooltip");
  if (!tooltip) return;
  if (!item) {
    tooltip.hidden = true;
    return;
  }
  tooltip.hidden = false;
  tooltip.style.left = `${Math.min(event.offsetX + 14, $("#worldMapCanvas").clientWidth - 220)}px`;
  tooltip.style.top = `${Math.max(14, event.offsetY - 64)}px`;
  tooltip.innerHTML = `
    <strong>${escapeHtml(item.categoryLabel)}</strong><br>
    ${escapeHtml(item.location)}<br>
    ${escapeHtml(item.eventTone)} • ${item.mentions} mentions<br>
    ${escapeHtml(item.sourceHost)}
  `;
}

function renderWorldActivity() {
  const status = $("#worldStatus");
  const updated = $("#worldUpdated");
  const legend = $("#worldLegend");
  const stats = $("#worldStats");
  const feed = $("#worldFeed");
  if (!status || !updated || !legend || !stats || !feed) return;
  const total = state.worldItems.length;
  status.textContent = state.worldError && !total
    ? `GDELT unavailable: ${state.worldError}`
    : `GDELT 2.0 events • ${total} geocoded reports`;
  status.classList.toggle("negative", !!state.worldError && !total);
  updated.textContent = state.worldFetchedAt ? `Updated ${activityTime(state.worldFetchedAt)}` : "Waiting";
  const worldRisk = worldRiskAnalysis();
  legend.innerHTML = [
    `<button class="legend-chip ${state.worldFilter === "all" ? "active" : ""}" data-world-filter="all" style="--chip-color: var(--green)" type="button"><i></i><strong>All</strong><span>${total}</span></button>`,
    ...state.worldCategories.map((category) => `
      <button class="legend-chip ${state.worldFilter === category.id ? "active" : ""}" data-world-filter="${escapeHtml(category.id)}" style="--chip-color: ${escapeHtml(category.color)}" type="button">
        <i></i><strong>${escapeHtml(category.label)}</strong><span>${category.count}</span>
      </button>
    `)
  ].join("");
  stats.innerHTML = [
    ["Reports", total],
    ["Filtered", visibleWorldItems().length],
    ["Categories", state.worldCategories.filter((category) => category.count > 0).length],
    ["Risk overlay", worldRisk.source === "offline" ? "Waiting" : `${worldRisk.score.toFixed(1)}`],
    ["Latency", state.worldLatencyMs ? `${state.worldLatencyMs}ms` : "Waiting"],
    ["Basemap", state.worldOutline.length ? "Natural Earth" : "Loading"]
  ].map(([label, value]) => `<article class="diagnostic-card"><span>${label}</span><strong>${value}</strong></article>`).join("");
  const items = visibleWorldItems().slice(0, 24);
  feed.innerHTML = items.length ? items.map((item) => `
    <article class="world-event" data-world-event="${escapeHtml(item.id)}">
      <div>
        <span class="eyebrow" style="color: ${escapeHtml(worldCategory(item.category).color)}">${escapeHtml(item.categoryLabel)} • ${escapeHtml(item.country || "GDELT")}</span>
        <strong>${escapeHtml(item.title)}</strong>
      </div>
      <span>${escapeHtml(item.location)} • ${escapeHtml(item.eventTone)} • ${item.mentions} mentions</span>
      <div class="news-meta">
        <span>${activityTime(item.publishedAt)}</span>
        <a href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.sourceHost)}</a>
      </div>
    </article>
  `).join("") : `
    <article class="world-event">
      <strong>No sourced geocoded reports in this filter</strong>
      <span>${escapeHtml(state.worldError || "GDELT returned no records for this category in the current window.")}</span>
    </article>
  `;
  drawWorldMap();
}

function getSymbolResearch(symbol, range = "3M") {
  const candles = getSeries(symbol, range);
  const profile = profileFor(symbol);
  const quote = quoteFor(symbol);
  if (!candles.length) {
    return { symbol, candles, signal: null, profile, quote };
  }
  const signal = predictionModel(symbol, candles);
  if (Number.isFinite(quote?.price)) {
    signal.quant.latest = quote.price;
    signal.quant.momentum = Number.isFinite(quote.changePercent) ? quote.changePercent : signal.quant.momentum;
  }
  return { symbol, candles, signal, profile, quote };
}

function renderFactorStack(signal) {
  $("#factorStack").innerHTML = signal.factors
    .map((factor) => {
      const hasValue = Number.isFinite(factor.value);
      const width = hasValue ? Math.min(100, Math.max(6, Math.abs(factor.value) * 2.5)) : 100;
      const tone = hasValue ? (factor.value >= 0 ? "positive" : "negative") : "neutral";
      const signed = hasValue && factor.value > 0 ? "+" : "";
      return `
        <div class="factor-row">
          <div>
            <strong>${factor.label}</strong>
            <span>${factor.weight}</span>
          </div>
          <div class="factor-track"><i class="${tone}" style="width: ${width}%"></i></div>
          <em class="${tone}">${hasValue ? `${signed}${factor.value.toFixed(1)}` : "--"}</em>
        </div>
      `;
    })
    .join("");
}

function renderForecastTable(symbol, candles) {
  $("#forecastTable").innerHTML = forecastHorizons(symbol, candles)
    .map(
      (row) => `
        <div class="forecast-row">
          <span>${row.label}</span>
          <strong>${formatPrice(symbol, row.target)}</strong>
          <small>${formatPrice(symbol, row.low)}-${formatPrice(symbol, row.high)} • ${row.confidence}/100 model score • ${row.mode}</small>
        </div>
      `
    )
    .join("");
}

function renderQuoteDetails(symbol, signal) {
  const quote = quoteFor(symbol);
  const latest = priceFor(symbol, signal.quant.latest);
  const previous = quote?.previousClose || signal.quant.latest - latest * signal.quant.momentum / 100;
  const change = Number.isFinite(quote?.change) ? quote.change : latest - previous;
  const changePercent = Number.isFinite(quote?.changePercent) ? quote.changePercent : signal.quant.momentum;
  const rows = [
    ["Last", formatPrice(symbol, latest)],
    ["Change", `${change >= 0 ? "+" : ""}${formatPrice(symbol, change)} (${changePercent.toFixed(2)}%)`],
    ["Day high", quote?.dayHigh ? formatPrice(symbol, quote.dayHigh) : "Waiting"],
    ["Day low", quote?.dayLow ? formatPrice(symbol, quote.dayLow) : "Waiting"],
    ["Volume", quote?.volume ? quote.volume.toLocaleString() : "Waiting"],
    ["Market time", quote?.marketTime ? new Date(quote.marketTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Waiting"]
  ];
  $("#quoteDetails").innerHTML = rows
    .map(([label, value]) => `<div class="quote-row"><span>${label}</span><strong>${value}</strong></div>`)
    .join("");
}

function renderTechnicalSummary(symbol, signal) {
  const latest = priceFor(symbol, signal.quant.latest);
  const aboveVwap = latest >= signal.quant.vwap.at(-1);
  const macdRising = signal.quant.macd.histogram.at(-1) >= signal.quant.macd.histogram.at(-2);
  const rows = [
    ["VWAP", aboveVwap ? "Above" : "Below"],
    ["MACD", macdRising ? "Improving" : "Fading"],
    ["ATR", formatPrice(symbol, signal.quant.atr)],
    ["Support", formatPrice(symbol, signal.quant.levels.support)],
    ["Resistance", formatPrice(symbol, signal.quant.levels.resistance)],
    ["Regime", signal.quant.ema12.at(-1) > signal.quant.ema26.at(-1) ? "Trend up" : "Trend down"]
  ];
  $("#technicalSummary").innerHTML = rows
    .map(([label, value]) => `<div class="quote-row"><span>${label}</span><strong>${value}</strong></div>`)
    .join("");
}

function renderTradePlan(symbol, signal) {
  const latest = priceFor(symbol, signal.quant.latest);
  const atr = Math.max(signal.quant.atr, latest * 0.0025);
  const longBias = signal.direction === "Up bias";
  const entry = latest;
  const stop = longBias ? Math.min(signal.quant.levels.support, latest - atr * 1.4) : Math.max(signal.quant.levels.resistance, latest + atr * 1.4);
  const target = longBias ? Math.max(signal.quant.levels.resistance, latest + atr * 2.2) : Math.min(signal.quant.levels.support, latest - atr * 2.2);
  const risk = Math.abs(entry - stop);
  const reward = Math.abs(target - entry);
  const ratio = risk ? reward / risk : 0;
  const rows = [
    ["Bias", signal.direction, `${signal.confidence}/100 quant score`],
    ["Entry zone", formatPrice(symbol, entry), "Use limit/confirmation rules"],
    ["Invalidation", formatPrice(symbol, stop), "Break means thesis is wrong"],
    ["Target", formatPrice(symbol, target), `${ratio.toFixed(2)}R research payoff`]
  ];
  $("#tradePlan").innerHTML = rows
    .map(
      ([label, value, note]) => `
        <div class="forecast-row">
          <span>${label}</span>
          <strong>${value}</strong>
          <small>${note}</small>
        </div>
      `
    )
    .join("");
}

function renderDashboard() {
  const primarySymbols = Object.keys(symbols).slice(0, 8);
  $("#marketTape").innerHTML = primarySymbols
    .map((symbol) => {
      const quote = quoteFor(symbol);
      const change = Number.isFinite(quote?.changePercent) ? quote.changePercent : null;
      const changeClass = change === null ? "neutral" : change >= 0 ? "positive" : "negative";
      const label = change === null ? "Waiting" : `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`;
      return `<button class="tape-pill" data-symbol="${symbol}" type="button"><strong>${symbol}</strong><span class="${changeClass}">${label}</span><small>${quote ? "Yahoo" : "Waiting"}</small></button>`;
    })
    .join("");

  $("#marketOverview").innerHTML = macroOverview
    .map((item) => {
      const quote = quoteFor(item.yahooSymbol);
      const change = Number.isFinite(quote?.changePercent) ? quote.changePercent : null;
      const changeClass = change === null ? "neutral" : change >= 0 ? "positive" : "negative";
      const sign = change > 0 ? "+" : "";
      return `
        <article class="overview-card">
          <span>${item.label}</span>
          <strong>${quote ? formatMarketValue(quote, "Waiting", item.format) : "Waiting"}</strong>
          <small class="${changeClass}">${change === null ? "Waiting for Yahoo" : `${sign}${change.toFixed(2)}% ${item.symbol} • Yahoo`}</small>
        </article>
      `;
    })
    .join("");

  $("#watchlistRows").innerHTML = primarySymbols
    .map((symbol) => {
      const { signal, profile } = getSymbolResearch(symbol, "3M");
      const quote = quoteFor(symbol);
      const directionClass = signal?.direction === "Down bias" ? "negative" : signal?.direction === "Up bias" ? "positive" : "neutral";
      return `
        <button class="watch-row" data-symbol="${symbol}" type="button">
          <span><strong>${symbol}</strong><small>${profile.sector}</small></span>
          <span>${quote ? formatPrice(symbol, quote.price) : "Waiting"}</span>
          <span class="${directionClass}">${signal ? `${signal.confidence}/100` : quote ? "Yahoo" : "Waiting"}</span>
        </button>
      `;
    })
    .join("");

  const alerts = primarySymbols
    .map((symbol) => ({ symbol, quote: quoteFor(symbol) }))
    .filter(({ quote }) => Number.isFinite(quote?.changePercent))
    .sort((a, b) => Math.abs(b.quote.changePercent) - Math.abs(a.quote.changePercent))
    .slice(0, 5);
  $("#alertRows").innerHTML = alerts
    .map(({ symbol, quote }) => {
      const kind = quote.changePercent >= 0 ? "Live upside move" : "Live downside move";
      return `
        <article class="alert-row">
          <strong>${symbol}</strong>
          <span>${kind}</span>
          <em>${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%</em>
        </article>
      `;
    })
    .join("") || `<article class="alert-row"><strong>Live</strong><span>Waiting for Yahoo quotes</span><em>--</em></article>`;

  $("#briefingRows").innerHTML = dataIntegrityNotes
    .map((theme, index) => `<article class="briefing-row"><strong>0${index + 1}</strong><span>${theme}</span></article>`)
    .join("");

  $("#moverRows").innerHTML = primarySymbols
    .map((symbol) => ({ symbol, profile: profileFor(symbol), quote: quoteFor(symbol) }))
    .filter(({ quote }) => Number.isFinite(quote?.changePercent))
    .sort((a, b) => Math.abs(b.quote.changePercent) - Math.abs(a.quote.changePercent))
    .slice(0, 6)
    .map(({ symbol, quote, profile }) => `
      <button class="watch-row" data-symbol="${symbol}" type="button">
        <span><strong>${symbol}</strong><small>${profile.name}</small></span>
        <span class="${quote.changePercent >= 0 ? "positive" : "negative"}">${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%</span>
        <span>Yahoo</span>
      </button>
    `)
    .join("") || `<article class="watch-row"><span><strong>Waiting</strong><small>Yahoo quotes required</small></span><span>--</span><span>--</span></article>`;
}

function matrixReadoutText(symbol, candle) {
  if (!candle) return "Live OHLC";
  const label = candle.time
    ? new Date(candle.time).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : `Bar ${candle.day + 1}`;
  return `${label}  O ${formatPrice(symbol, candle.open)}  H ${formatPrice(symbol, candle.high)}  L ${formatPrice(symbol, candle.low)}  C ${formatPrice(symbol, candle.close)}  Vol ${numberValue(candle.volume || 0)}`;
}

function drawMiniChart(canvas, symbol, candles, index) {
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const width = rect.width;
  const height = rect.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#050908";
  ctx.fillRect(0, 0, width, height);
  if (!candles.length) {
    ctx.fillStyle = "#94aba2";
    ctx.font = "13px system-ui";
    ctx.fillText("Waiting for Yahoo candles", 16, 30);
    return;
  }
  const windowed = viewportSlice(candles, state.matrixViewports[index], 8);
  state.matrixViewports[index] = windowed.viewport;
  canvas.dataset.viewport = `${windowed.viewport.start}-${windowed.viewport.end}/${candles.length}`;
  const visible = windowed.candles;
  const pad = { top: 18, right: 18, bottom: 48, left: 42 };
  const closes = visible.map((candle) => candle.close);
  const max = Math.max(...visible.map((candle) => candle.high));
  const min = Math.min(...visible.map((candle) => candle.low));
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const xStep = plotWidth / Math.max(1, visible.length - 1);
  const x = (localIndex) => pad.left + localIndex * xStep;
  const y = (value) => pad.top + ((max - value) / Math.max(0.0001, max - min)) * plotHeight;
  ctx.strokeStyle = "rgba(255,255,255,.07)";
  ctx.lineWidth = 1;
  for (let line = 0; line <= 4; line += 1) {
    const gy = pad.top + (plotHeight / 4) * line;
    const price = max - ((max - min) / 4) * line;
    ctx.beginPath();
    ctx.moveTo(pad.left, gy);
    ctx.lineTo(width - pad.right, gy);
    ctx.stroke();
    ctx.fillStyle = "#82949a";
    ctx.font = "11px system-ui";
    ctx.fillText(formatPrice(symbol, price), width - pad.right - 58, gy - 4);
  }
  visible.forEach((candle, localIndex) => {
    const candleX = x(localIndex);
    const up = candle.close >= candle.open;
    const color = up ? "#42e39b" : "#ff637f";
    const bodyWidth = Math.max(3, Math.min(9, xStep * 0.56));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(candleX, y(candle.high));
    ctx.lineTo(candleX, y(candle.low));
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(
      candleX - bodyWidth / 2,
      Math.min(y(candle.open), y(candle.close)),
      bodyWidth,
      Math.max(2, Math.abs(y(candle.open) - y(candle.close)))
    );
  });
  const vwap = calculateVwap(candles);
  drawLine(ctx, vwap.slice(windowed.viewport.start, windowed.viewport.end + 1), x, y, "rgba(255,255,255,.72)", 1.3, [4, 4]);
  const maxVolume = Math.max(...visible.map((candle) => candle.volume || 0), 1);
  const volumeTop = height - 36;
  const volumeHeight = 24;
  visible.forEach((candle, localIndex) => {
    const barHeight = ((candle.volume || 0) / maxVolume) * volumeHeight;
    ctx.fillStyle = candle.close >= candle.open ? "rgba(66,227,155,.24)" : "rgba(255,99,127,.22)";
    ctx.fillRect(x(localIndex) - Math.max(2, xStep * 0.28), volumeTop + volumeHeight - barHeight, Math.max(2, xStep * 0.56), barHeight);
  });
  const pointer = state.matrixPointers[index];
  if (pointer !== null && pointer !== undefined) {
    const globalIndex = Math.max(windowed.viewport.start, Math.min(windowed.viewport.end, pointer));
    const localIndex = globalIndex - windowed.viewport.start;
    const candle = candles[globalIndex];
    ctx.strokeStyle = "rgba(242,246,243,.35)";
    ctx.beginPath();
    ctx.moveTo(x(localIndex), pad.top);
    ctx.lineTo(x(localIndex), volumeTop + volumeHeight);
    ctx.stroke();
    ctx.fillStyle = "#f2f6f3";
    ctx.beginPath();
    ctx.arc(x(localIndex), y(candle.close), 3, 0, Math.PI * 2);
    ctx.fill();
    const readout = $(`#matrixReadout${index}`);
    if (readout) readout.textContent = matrixReadoutText(symbol, candle);
  }
  ctx.fillStyle = "#94aba2";
  ctx.font = "12px system-ui";
  ctx.fillText(formatPrice(symbol, closes.at(-1)), pad.left, height - 8);
  ctx.fillText(`${windowed.viewport.start + 1}-${windowed.viewport.end + 1}/${candles.length}`, width - pad.right - 70, height - 8);
}

function renderMatrixChart(index) {
  const resolved = resolveSymbol(state.matrixSymbols[index]);
  const quote = quoteFor(resolved);
  const candles = getLiveSeries(resolved, state.range);
  const title = $(`#matrixTitle${index}`);
  const meta = $(`#matrixMeta${index}`);
  const canvas = $(`#matrixChart${index}`);
  const readout = $(`#matrixReadout${index}`);
  if (!title || !meta || !canvas) return;
  title.textContent = resolved;
  const change = Number.isFinite(quote?.changePercent) ? `${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%` : "Waiting";
  meta.textContent = quote ? `${formatPrice(resolved, quote.price)} • ${change}` : "Waiting for Yahoo";
  meta.className = quote?.changePercent >= 0 ? "positive" : quote?.changePercent < 0 ? "negative" : "";
  if (readout && state.matrixPointers[index] == null) readout.textContent = candles.length ? matrixReadoutText(resolved, candles.at(-1)) : "Waiting for Yahoo candles";
  drawMiniChart(canvas, resolved, candles, index);
}

function renderMatrix() {
  state.matrixSymbols.forEach((symbol, index) => renderMatrixChart(index));
}

async function refreshMatrixCharts() {
  await refreshChartBatch(state.matrixSymbols.map(resolveSymbol), state.range, { render: false });
  state.matrixSymbols.forEach((symbol, index) => renderMatrixChart(index));
}

function renderScenario(signal) {
  const latest = priceFor(state.symbol, signal.quant.latest);
  const bear = latest * (1 - Math.max(0.06, signal.quant.volatility / 100 / 2.5));
  const base = latest * (1 + (signal.confidence - 50) / 1000);
  const bull = latest * (1 + Math.max(0.08, signal.confidence / 700));
  $("#scenarioRows").innerHTML = [
    ["Bear", bear, "Support test, price/volume deterioration"],
    ["Base", base, "Trend continues with mixed digestion"],
    ["Bull", bull, "Constructive trend extension; not an event forecast"]
  ]
    .map(
      ([label, value, detail]) => `
        <div class="scenario-row">
          <span>${label}</span>
          <strong>${formatPrice(state.symbol, value)}</strong>
          <small>${detail}</small>
        </div>
      `
    )
    .join("");
}

function renderCatalysts(symbol) {
  $("#catalystFeed").innerHTML = catalystTemplates
    .slice(0, 4)
    .map((item) => {
      return `
        <article class="news-card">
          <strong>${item}</strong>
          <p>Research checklist item. No event timing is asserted without a connected calendar source.</p>
          <div class="news-meta"><span>status</span><span>check manually</span></div>
        </article>
      `;
    })
    .join("");
}

function renderScreener() {
  const rows = Object.keys(symbols)
    .map((symbol) => getSymbolResearch(symbol, "3M"))
    .filter(({ signal, quote }) => {
      if (!signal) return state.screenerFilter === "all";
      if (state.screenerFilter === "up") return signal.direction === "Up bias";
      if (state.screenerFilter === "momentum") return Math.abs(quote?.changePercent || 0) >= 1;
      if (state.screenerFilter === "risk") return signal.quant.volatility < 18;
      return true;
    })
    .sort((a, b) => (b.signal?.confidence || 0) - (a.signal?.confidence || 0));

  $("#screenerTable").innerHTML = rows
    .map(({ symbol, signal, profile, quote }) => {
      const directionClass = signal?.direction === "Down bias" ? "negative" : signal?.direction === "Up bias" ? "positive" : "neutral";
      return `
        <tr class="screener-row" data-symbol="${symbol}">
          <td><strong>${symbol}</strong><br><span>${profile.name}</span></td>
          <td>${profile.sector}</td>
          <td class="${directionClass}">${signal ? signal.direction : "Waiting"}<br><span>${signal ? `${signal.confidence}/100 quant` : "Load chart for technicals"}</span></td>
          <td>${quote ? formatPrice(symbol, quote.price) : "Waiting"}</td>
          <td class="${quote?.changePercent >= 0 ? "positive" : quote?.changePercent < 0 ? "negative" : "neutral"}">${Number.isFinite(quote?.changePercent) ? `${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%` : "Waiting"}</td>
          <td>${signal ? Math.round(signal.quant.rsi) : "Waiting"}</td>
          <td>${signal ? `${Math.round(signal.quant.volatility)}%` : "Waiting"}</td>
          <td>${quote?.exchange || quote?.instrumentType || "Yahoo required"}</td>
        </tr>
      `;
    })
    .join("") || `<tr><td colspan="8">Waiting for Yahoo chart data. No generated screener rows are shown.</td></tr>`;
}

function renderPortfolio() {
  const tbody = $("#holdingsTable");
  const rows = state.portfolio.map((holding, index) => {
    const quote = quoteFor(holding.symbol);
    const latest = Number.isFinite(quote?.price) ? quote.price : null;
    const value = latest === null ? 0 : latest * holding.shares;
    const cost = holding.cost * holding.shares;
    const pl = latest === null ? 0 : value - cost;
    return { ...holding, index, latest, value, cost, pl, hasLivePrice: latest !== null };
  });
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const totalPL = rows.reduce((sum, row) => sum + row.pl, 0);
  const risk = rows.length ? Math.min(99, Math.round(rows.reduce((sum, row) => sum + Math.abs(row.pl / Math.max(row.cost, 1)) * 100, 0) + rows.length * 9)) : 0;

  $("#portfolioValue").textContent = money(total);
  $("#portfolioPL").textContent = money(totalPL);
  $("#portfolioPL").className = totalPL >= 0 ? "positive" : "negative";
  $("#portfolioRisk").textContent = risk;
  $("#allocationBars").innerHTML = rows.length
    ? rows
        .sort((a, b) => b.value - a.value)
        .map((row) => {
          const width = total ? Math.max(4, (row.value / total) * 100) : 0;
          return `
            <div class="allocation-row">
              <span>${row.symbol}</span>
              <div class="allocation-track"><i style="width: ${width}%"></i></div>
              <strong>${Math.round(width)}%</strong>
            </div>
          `;
        })
        .join("")
    : `<p>Add holdings to see exposure by position.</p>`;
  $("#portfolioDiagnostics").innerHTML = [
    ["Diversification", rows.length ? (rows.length >= 6 ? "Strong" : rows.length >= 3 ? "Building" : "No holdings") : "No holdings"],
    ["Largest position", rows[0] && total ? `${rows[0].symbol} ${Math.round((rows[0].value / total) * 100)}%` : "None"],
    ["Return profile", rows.length ? (totalPL >= 0 ? "Net positive" : "Needs review") : "No holdings"],
    ["Risk posture", rows.length ? (risk > 70 ? "Aggressive" : risk > 35 ? "Balanced" : "Conservative") : "No holdings"]
  ]
    .map(([label, value]) => `<article class="diagnostic-card"><span>${label}</span><strong>${value}</strong></article>`)
    .join("");
  tbody.innerHTML = rows.length
    ? rows
        .map(
          (row) => `
            <tr>
              <td><strong>${row.symbol}</strong></td>
              <td>${row.shares}</td>
              <td>${row.hasLivePrice ? money(row.value) : "Waiting"}</td>
              <td class="${row.pl >= 0 ? "positive" : "negative"}">${row.hasLivePrice ? money(row.pl) : "Waiting"}</td>
              <td><button class="remove-btn" data-remove="${row.index}" type="button">Remove</button></td>
            </tr>
          `
        )
        .join("")
    : `<tr><td colspan="5">Add a position to start tracking portfolio exposure.</td></tr>`;

  localStorage.setItem(storageKeys.portfolio, JSON.stringify(state.portfolio));
}

function renderScan(symbol) {
  const cleanSymbol = resolveSymbol(symbol, "AAPL");
  const candles = getSeries(cleanSymbol, "3M");
  const quote = quoteFor(cleanSymbol);
  if (!candles.length) {
    $("#scanResult").innerHTML = `
      <article class="news-card">
        <strong>${cleanSymbol} waiting for Yahoo chart data</strong>
        <p>No quant score is shown until live candles are returned for this symbol.</p>
        <div class="news-meta"><span>source</span><span>Yahoo required</span></div>
      </article>
    `;
    return;
  }
  const signal = predictionModel(cleanSymbol, candles);
  if (quote?.price) signal.quant.latest = quote.price;
  const latest = signal.quant.latest;
  const downside = latest * (1 - Math.max(0.03, signal.quant.volatility / 100 / 4));
  const upside = latest * (1 + Math.max(0.04, signal.confidence / 1000));
  const directionClass = signal.direction === "Down bias" ? "negative" : signal.direction === "Up bias" ? "positive" : "neutral";

  $("#scanResult").innerHTML = `
    <article class="news-card">
      <div class="signal-main">
        <div>
          <span class="eyebrow">${cleanSymbol} result</span>
          <strong class="${directionClass}">${signal.direction}</strong>
          <span>${signal.confidence}/100 quant score</span>
        </div>
        <div id="scanGauge" class="signal-gauge" style="--score: ${signal.confidence}">${signal.confidence}</div>
      </div>
      <div class="score-line"><div class="score-fill" style="--width: ${signal.confidence}%"></div></div>
    </article>
    <article class="news-card">
      <strong>Quant read</strong>
      <p>Last price ${formatPrice(cleanSymbol, latest)}. RSI ${Math.round(signal.quant.rsi)}, momentum ${signal.quant.momentum.toFixed(1)}%, annualized volatility ${Math.round(signal.quant.volatility)}%.</p>
    </article>
    <article class="news-card">
      <strong>Scenario range</strong>
      <p>Model scenario support near ${formatPrice(cleanSymbol, downside)} and upside range near ${formatPrice(cleanSymbol, upside)}. This is research output, not financial advice.</p>
    </article>
  `;
}

function setView(viewName) {
  $$(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.view === viewName));
  $$(".view").forEach((view) => view.classList.remove("active-view"));
  $(`#${viewName}View`).classList.add("active-view");
  if (viewName === "portfolio") renderPortfolio();
  if (viewName === "dashboard") renderDashboard();
  if (viewName === "screener") renderScreener();
  if (viewName === "news") {
    renderNewsPage();
    refreshNews();
  }
  if (viewName === "world") {
    renderWorldActivity();
    if (!state.worldOutline.length) refreshWorldOutline();
    if (!state.worldItems.length) refreshWorldActivity();
  }
  if (viewName === "matrix") {
    renderMatrix();
    refreshMatrixCharts();
  }
  if (viewName === "terminal") drawChart();
}

function syncTimeframeButtons() {
  $$(".timeframe").forEach((button) => button.classList.toggle("active", button.dataset.range === state.range));
}

async function selectSymbol(rawSymbol, options = {}) {
  const requested = normalizeSymbol(rawSymbol);
  const symbol = resolveSymbol(requested);
  state.aliasNotice = requested !== symbol ? `Resolved ${requested} to ${symbol}` : "";
  state.symbol = symbol;
  state.chartViewport = null;
  state.pointerIndex = null;
  $("#symbolSearch").value = symbol;
  if (options.updateUrl !== false) {
    const params = new URLSearchParams(window.location.search);
    params.set("symbol", symbol);
    params.set("range", state.range);
    window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);
  }
  $("#loadSymbol").textContent = "Loading";
  $("#chartSource").textContent = `Searching Yahoo for ${symbol}`;
  $("#dataFreshness").textContent = "Searching Yahoo";
  if (options.switchToTerminal !== false) setView("terminal");
  renderTerminal();
  const ok = await refreshChart(symbol, state.range);
  if (!ok) {
    state.feed = { ...state.feed, error: `No Yahoo chart found for ${symbol}` };
  }
  renderTerminal();
  renderDashboard();
  renderScreener();
  renderPortfolio();
  $("#loadSymbol").textContent = "Analyze";
}

function refreshVisibleData() {
  renderTopTicker();
  renderDashboard();
  renderPortfolio();
  renderScreener();
  renderMatrix();
  if ($("#worldView").classList.contains("active-view")) renderWorldActivity();
  renderScan($("#scanSymbol").value);
  if ($("#terminalView").classList.contains("active-view")) renderTerminal();
  displayFeedStatus();
}

function updateAccount() {
  const signOut = $("#signOut");
  if (signOut) signOut.hidden = !isSignedIn();
  if (isSignedIn()) {
    $("#accountName").textContent = state.account.name || state.account.email;
    $("#accountMeta").textContent = state.account.mode === "firebase"
      ? (state.firebaseSyncStatus || "Firebase signed in")
      : "Signed in locally";
    if (signOut) signOut.textContent = state.account.mode === "firebase" ? "Sign out of Firebase" : "Sign out local account";
    return;
  }
  if (state.account?.email) {
    $("#accountName").textContent = "Local account saved";
    $("#accountMeta").textContent = "Log in locally";
    if (signOut) signOut.textContent = "Sign out";
    return;
  }
  $("#accountName").textContent = "Guest research mode";
  $("#accountMeta").textContent = firebaseState.ready ? "Firebase ready" : "Local fallback enabled";
  if (signOut) signOut.textContent = "Sign out";
}

function pointerAnchor(event, rect, pad) {
  const plotLeft = pad.left;
  const plotRight = rect.width - pad.right;
  const clamped = Math.max(plotLeft, Math.min(plotRight, event.clientX - rect.left));
  return (clamped - plotLeft) / Math.max(1, plotRight - plotLeft);
}

function updateMainChartPointer(event) {
  if (!state.chart.length) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const pad = { left: 42, right: 68 };
  const viewport = normalizeViewport(state.chartViewport, state.chart.length, 12);
  const anchor = pointerAnchor(event, rect, pad);
  state.pointerIndex = Math.round(viewport.start + anchor * (viewport.end - viewport.start));
  drawChart();
}

function bindPrimaryChartInteractions() {
  const chart = $("#priceChart");
  $("#chartZoomIn").addEventListener("click", () => {
    if (!state.chart.length) return;
    state.chartViewport = zoomViewport(state.chartViewport, state.chart.length, 0.72, 0.5, 12);
    drawChart();
  });
  $("#chartZoomOut").addEventListener("click", () => {
    if (!state.chart.length) return;
    state.chartViewport = zoomViewport(state.chartViewport, state.chart.length, 1.32, 0.5, 12);
    drawChart();
  });
  $("#chartReset").addEventListener("click", () => {
    state.chartViewport = null;
    state.pointerIndex = null;
    $("#chartTooltip").hidden = true;
    drawChart();
  });
  chart.addEventListener("wheel", (event) => {
    if (!state.chart.length) return;
    event.preventDefault();
    const anchor = pointerAnchor(event, chart.getBoundingClientRect(), { left: 42, right: 68 });
    state.chartViewport = zoomViewport(state.chartViewport, state.chart.length, event.deltaY < 0 ? 0.76 : 1.28, anchor, 12);
    updateMainChartPointer(event);
  }, { passive: false });
  chart.addEventListener("pointerdown", (event) => {
    if (!state.chart.length) return;
    chart.setPointerCapture(event.pointerId);
    chart.classList.add("dragging");
    state.chartDrag = {
      clientX: event.clientX,
      viewport: normalizeViewport(state.chartViewport, state.chart.length, 12)
    };
  });
  chart.addEventListener("pointermove", (event) => {
    if (!state.chart.length) return;
    if (state.chartDrag) {
      const rect = chart.getBoundingClientRect();
      const visible = state.chartDrag.viewport.end - state.chartDrag.viewport.start + 1;
      const delta = Math.round(((state.chartDrag.clientX - event.clientX) / Math.max(1, rect.width - 110)) * visible);
      state.chartViewport = panViewport(state.chartDrag.viewport, state.chart.length, delta, 12);
    }
    updateMainChartPointer(event);
  });
  chart.addEventListener("pointerup", (event) => {
    if (chart.hasPointerCapture(event.pointerId)) chart.releasePointerCapture(event.pointerId);
    chart.classList.remove("dragging");
    state.chartDrag = null;
  });
  chart.addEventListener("pointercancel", () => {
    chart.classList.remove("dragging");
    state.chartDrag = null;
  });
  chart.addEventListener("mouseleave", () => {
    if (state.chartDrag) return;
    state.pointerIndex = null;
    $("#chartTooltip").hidden = true;
    drawChart();
  });
}

function matrixContext(index) {
  const symbol = resolveSymbol(state.matrixSymbols[index]);
  const candles = getLiveSeries(symbol, state.range);
  return { symbol, candles };
}

function updateMatrixPointer(index, event) {
  const { symbol, candles } = matrixContext(index);
  if (!candles.length) return;
  const canvas = event.currentTarget;
  const rect = canvas.getBoundingClientRect();
  const viewport = normalizeViewport(state.matrixViewports[index], candles.length, 8);
  const anchor = pointerAnchor(event, rect, { left: 42, right: 18 });
  state.matrixPointers[index] = Math.round(viewport.start + anchor * (viewport.end - viewport.start));
  const readout = $(`#matrixReadout${index}`);
  if (readout) readout.textContent = matrixReadoutText(symbol, candles[state.matrixPointers[index]]);
  renderMatrixChart(index);
}

function bindMatrixChartInteractions() {
  $$(".matrix-tool").forEach((button) => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.matrixIndex);
      const { candles } = matrixContext(index);
      if (!candles.length) return;
      if (button.dataset.matrixAction === "reset") state.matrixViewports[index] = null;
      if (button.dataset.matrixAction === "zoom-in") state.matrixViewports[index] = zoomViewport(state.matrixViewports[index], candles.length, 0.7, 0.5, 8);
      if (button.dataset.matrixAction === "zoom-out") state.matrixViewports[index] = zoomViewport(state.matrixViewports[index], candles.length, 1.35, 0.5, 8);
      renderMatrixChart(index);
    });
  });
  $$("#matrixView canvas").forEach((canvas, index) => {
    canvas.addEventListener("wheel", (event) => {
      const { candles } = matrixContext(index);
      if (!candles.length) return;
      event.preventDefault();
      const anchor = pointerAnchor(event, canvas.getBoundingClientRect(), { left: 42, right: 18 });
      state.matrixViewports[index] = zoomViewport(state.matrixViewports[index], candles.length, event.deltaY < 0 ? 0.72 : 1.32, anchor, 8);
      updateMatrixPointer(index, event);
    }, { passive: false });
    canvas.addEventListener("pointerdown", (event) => {
      const { candles } = matrixContext(index);
      if (!candles.length) return;
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add("dragging");
      state.matrixDrags[index] = {
        clientX: event.clientX,
        viewport: normalizeViewport(state.matrixViewports[index], candles.length, 8)
      };
    });
    canvas.addEventListener("pointermove", (event) => {
      const { candles } = matrixContext(index);
      if (!candles.length) return;
      const drag = state.matrixDrags[index];
      if (drag) {
        const rect = canvas.getBoundingClientRect();
        const visible = drag.viewport.end - drag.viewport.start + 1;
        const delta = Math.round(((drag.clientX - event.clientX) / Math.max(1, rect.width - 60)) * visible);
        state.matrixViewports[index] = panViewport(drag.viewport, candles.length, delta, 8);
      }
      updateMatrixPointer(index, event);
    });
    canvas.addEventListener("pointerup", (event) => {
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      canvas.classList.remove("dragging");
      state.matrixDrags[index] = null;
    });
    canvas.addEventListener("pointercancel", () => {
      canvas.classList.remove("dragging");
      state.matrixDrags[index] = null;
    });
    canvas.addEventListener("mouseleave", () => {
      if (state.matrixDrags[index]) return;
      state.matrixPointers[index] = null;
      renderMatrixChart(index);
    });
  });
}

function bindEvents() {
  $$(".nav-item").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
  $$(".timeframe").forEach((button) => {
    button.addEventListener("click", () => {
      $$(".timeframe").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      state.range = button.dataset.range;
      state.chartViewport = null;
      state.pointerIndex = null;
      state.matrixViewports = [null, null, null, null];
      state.matrixPointers = [null, null, null, null];
      const params = new URLSearchParams(window.location.search);
      params.set("symbol", state.symbol);
      params.set("range", state.range);
      window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);
      renderTerminal();
      refreshChart(state.symbol, state.range).then(renderTerminal);
    });
  });
  ["toggleEma", "toggleBollinger", "toggleVolume", "toggleGrid", "toggleVwap", "toggleLevels"].forEach((id) => {
    $(`#${id}`).addEventListener("change", drawChart);
  });
  $("#loadSymbol").addEventListener("click", () => {
    selectSymbol($("#symbolSearch").value, { switchToTerminal: true });
  });
  $("#symbolSearch").addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("#loadSymbol").click();
  });
  $("#rescanNews").addEventListener("click", () => {
    state.newsCycle += 1;
    refreshNews();
  });
  $("#refreshNews").addEventListener("click", () => refreshNews());
  $("#newsFilterRow").addEventListener("click", (event) => {
    const button = event.target.closest("[data-news-filter]");
    if (!button) return;
    state.newsFilter = button.dataset.newsFilter;
    renderNewsPage();
  });
  $("#refreshWorld").addEventListener("click", () => refreshWorldActivity());
  $("#worldLegend").addEventListener("click", (event) => {
    const button = event.target.closest("[data-world-filter]");
    if (!button) return;
    state.worldFilter = button.dataset.worldFilter;
    state.worldPointer = null;
    renderWorldActivity();
  });
  $("#worldMapCanvas").addEventListener("pointermove", (event) => {
    const nearest = nearestWorldItem(event);
    state.worldPointer = nearest;
    updateWorldTooltip(nearest, event);
    drawWorldMap();
  });
  $("#worldMapCanvas").addEventListener("mouseleave", () => {
    state.worldPointer = null;
    updateWorldTooltip(null);
    drawWorldMap();
  });
  $("#saveThesis").addEventListener("click", () => {
    state.notes[state.symbol] = $("#thesisNotes").value.trim();
    localStorage.setItem(storageKeys.notes, JSON.stringify(state.notes));
    scheduleFirebaseUserDataSave();
    $("#noteStatus").textContent = `Saved ${state.symbol}`;
  });
  $("#thesisNotes").addEventListener("input", () => {
    state.notes[state.symbol] = $("#thesisNotes").value;
    localStorage.setItem(storageKeys.notes, JSON.stringify(state.notes));
    scheduleFirebaseUserDataSave();
    $("#noteStatus").textContent = "Draft saved";
  });
  $("#marketTape").addEventListener("click", (event) => {
    const button = event.target.closest("[data-symbol]");
    if (!button) return;
    selectSymbol(button.dataset.symbol, { switchToTerminal: true });
  });
  $("#watchlistRows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-symbol]");
    if (!button) return;
    selectSymbol(button.dataset.symbol, { switchToTerminal: true });
  });
  $("#moverRows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-symbol]");
    if (!button) return;
    selectSymbol(button.dataset.symbol, { switchToTerminal: true });
  });
  $("#shuffleWatchlist").addEventListener("click", () => refreshQuotes().then(renderDashboard));
  $$(".filter-chip").forEach((button) => {
    button.addEventListener("click", () => {
      state.screenerFilter = button.dataset.filter;
      $$(".filter-chip").forEach((item) => item.classList.toggle("active", item === button));
      renderScreener();
    });
  });
  $("#screenerTable").addEventListener("click", (event) => {
    const row = event.target.closest("[data-symbol]");
    if (!row) return;
    selectSymbol(row.dataset.symbol, { switchToTerminal: true });
  });
  $("#matrixForm").addEventListener("submit", (event) => {
    event.preventDefault();
    state.matrixSymbols = $$(".matrix-symbol").map((input) => resolveSymbol(input.value));
    state.matrixViewports = [null, null, null, null];
    state.matrixPointers = [null, null, null, null];
    renderMatrix();
    refreshMatrixCharts();
  });
  bindPrimaryChartInteractions();
  bindMatrixChartInteractions();
  $("#holdingForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const symbol = resolveSymbol($("#holdingSymbol").value);
    const shares = Number($("#holdingShares").value);
    const cost = Number($("#holdingCost").value);
    if (!symbol || !shares || !cost) return;
    state.portfolio.push({ symbol, shares, cost });
    event.currentTarget.reset();
    renderPortfolio();
    scheduleFirebaseUserDataSave();
  });
  $("#holdingsTable").addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove]");
    if (!button) return;
    state.portfolio.splice(Number(button.dataset.remove), 1);
    renderPortfolio();
    scheduleFirebaseUserDataSave();
  });
  $("#runScan").addEventListener("click", () => {
    const scanSymbol = resolveSymbol($("#scanSymbol").value, "AAPL");
    $("#scanSymbol").value = scanSymbol;
    renderScan(scanSymbol);
    refreshChart(scanSymbol, "3M").then(() => renderScan(scanSymbol));
  });
  $$(".auth-tab").forEach((button) => {
    button.addEventListener("click", () => setAuthMode(button.dataset.auth));
  });
  $("#authForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      if (state.authMode === "signup") await createAccount();
      else await logInAccount();
    } catch (error) {
      setAuthStatus(error.message, "negative");
    }
  });
  $("#signOut").addEventListener("click", signOutAccount);
  window.addEventListener("resize", drawChart);
  window.addEventListener("resize", renderMatrix);
  window.addEventListener("resize", drawWorldMap);
}

bindEvents();
setAuthMode("login");
$("#symbolSearch").value = state.symbol;
syncTimeframeButtons();
updateAccount();
initializeFirebaseAuth();
renderDashboard();
renderTerminal();
renderPortfolio();
renderScreener();
renderMatrix();
renderWorldActivity();
renderScan("AAPL");
displayFeedStatus();
renderTopTicker();
if (bootParams.has("symbol")) setView("terminal");

async function bootLiveData() {
  await refreshQuotes();
  await Promise.allSettled([
    refreshChart(state.symbol, state.range, { render: false }),
    refreshChartBatch(researchSymbols(), "3M", { render: false }),
    refreshChartBatch(state.matrixSymbols.map(resolveSymbol), state.range, { render: false }),
    refreshNews({ render: false }),
    refreshWorldOutline({ render: false }),
    refreshWorldActivity({ render: false })
  ]);
  refreshVisibleData();
  renderNewsPage();
  renderWorldActivity();
}

bootLiveData();
setInterval(() => {
  refreshQuotes().then(refreshVisibleData);
}, 10000);
setInterval(() => {
  refreshChart(state.symbol, state.range, { render: false }).then(() => {
    if ($("#terminalView").classList.contains("active-view")) renderTerminal();
  });
}, 30000);
setInterval(() => {
  refreshChartBatch(researchSymbols(), "3M", { render: false }).then(refreshVisibleData);
}, 120000);
setInterval(() => {
  refreshNews();
}, 60000);
setInterval(() => {
  refreshWorldActivity({ render: $("#worldView").classList.contains("active-view") });
}, 300000);
