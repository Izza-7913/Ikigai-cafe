// GET /api/flags — tells the Ikigai Café homepage which features are switched on.
//
// The flag lives in Azure App Configuration (Feature manager → "merry-ikigai-promo").
// This function reads it server-side, so the App Configuration key never reaches
// the browser; customers only ever see { "merryIkigaiPromo": true | false }.
const { app } = require("@azure/functions");
const { AppConfigurationClient, parseFeatureFlag, featureFlagPrefix } = require("@azure/app-configuration");

const FLAG_NAME = "merry-ikigai-promo";
const CACHE_MS = 15_000; // re-read the flag at most every 15s (keeps us far below the Free tier's 1,000 requests/day)

let cache = { value: null, source: null, readAt: 0 };
let client = null;

function getClient() {
  const conn = process.env.APP_CONFIG_CONNECTION_STRING;
  if (!conn) throw new Error("APP_CONFIG_CONNECTION_STRING is not set");
  if (!client) client = new AppConfigurationClient(conn);
  return client;
}

async function readPromoFlag(log = console) {
  const now = Date.now();
  if (cache.value !== null && now - cache.readAt < CACHE_MS) {
    return { enabled: cache.value, source: "cache" };
  }
  try {
    const setting = await getClient().getConfigurationSetting({ key: featureFlagPrefix + FLAG_NAME });
    const enabled = parseFeatureFlag(setting).value.enabled === true;
    cache = { value: enabled, source: "app-configuration", readAt: now };
    return { enabled, source: "app-configuration" };
  } catch (err) {
    // Fail safe: if the flag can't be read (missing setting, network issue, quota hit),
    // keep the promo OFF. The Christmas homepage still works; only the discount stays hidden.
    log.warn ? log.warn(`Feature flag read failed, defaulting promo OFF: ${err.message}`) : null;
    return { enabled: false, source: "fail-safe-default" };
  }
}

async function handler(request, context) {
  const { enabled, source } = await readPromoFlag(context);
  return {
    status: 200,
    headers: { "Cache-Control": "no-store" }, // never let a browser or CDN keep an old answer
    jsonBody: { merryIkigaiPromo: enabled, source, checkedAt: new Date().toISOString() },
  };
}

app.http("flags", { methods: ["GET"], authLevel: "anonymous", route: "flags", handler });

module.exports = { handler, readPromoFlag, _resetForTests: () => { cache = { value: null, source: null, readAt: 0 }; client = null; } };
