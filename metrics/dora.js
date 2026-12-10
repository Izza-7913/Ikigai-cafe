// Ikigai Café: DORA delivery metrics, computed live from the public GitHub API.
//
// Definitions used (also shown on the page):
//   Deployment      = a completed run of the Azure Static Web Apps workflow triggered by a push to main
//                     (that is what puts a new version on the production URL).
//   Lead time       = first commit of the change -> production deploy finished.
//   Failed change   = a production deploy whose workflow failed (e.g. production smoke tests),
//                     or whose pull request was later rolled back with a "Revert" pull request.
//   Time to restore = failed deploy finished -> the deploy that fixed it (the revert, or the next green deploy) finished.
//
// No token and no backend: the browser calls api.github.com directly (public repo, 60 requests/hour per visitor IP).
// One page load uses about 3 + (number of merged PRs) requests, and results are cached for 10 minutes.

const DORA_CONFIG = {
  owner: "Izza-7913",
  repo: "Ikigai-cafe",
  workflowFile: "azure-static-web-apps-calm-sand-0f8df3c10.yml",
  branch: "main",
  cacheKey: "ikigai-dora-v1",
  cacheMinutes: 10,
};

// ---------------------------------------------------------------- pure calculation (no network, testable)

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Which PR number does a "Revert" PR undo? GitHub's Revert button writes "Reverts owner/repo#12"
// in the body and names the branch "revert-12-<original-branch>".
function revertedPrNumber(pr) {
  const fromBody = /Reverts\s+[\w.-]+\/[\w.-]+#(\d+)/i.exec(pr.body || "");
  if (fromBody) return Number(fromBody[1]);
  const fromBranch = /^revert-(\d+)-/.exec((pr.head && pr.head.ref) || "");
  if (fromBranch) return Number(fromBranch[1]);
  return null;
}

/**
 * @param {object} data
 * @param {Array} data.runs       workflow runs (push to main, completed)
 * @param {Array} data.pulls      closed pull requests
 * @param {Object} data.firstCommitDates  { [prNumber]: ISO date of the PR's first commit }
 * @param {Date}  [data.now]
 */
function computeDora({ runs, pulls, firstCommitDates, now = new Date() }) {
  const merged = pulls.filter((p) => p.merged_at);
  const prByMergeSha = new Map(merged.map((p) => [p.merge_commit_sha, p]));

  // revert PR -> the PR it undid
  const revertOf = new Map();
  for (const p of merged) {
    const target = revertedPrNumber(p);
    if (target) revertOf.set(target, p);
  }

  const deploys = runs
    .filter((r) => r.conclusion === "success" || r.conclusion === "failure")
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map((r) => {
      const pr = prByMergeSha.get(r.head_sha) || null;
      const deployedAt = new Date(r.updated_at);
      const firstCommit = pr && firstCommitDates[pr.number]
        ? new Date(firstCommitDates[pr.number])
        : new Date((r.head_commit && r.head_commit.timestamp) || r.created_at);
      const title = pr ? pr.title : ((r.head_commit && r.head_commit.message) || r.display_title || "").split("\n")[0];
      return {
        runId: r.id,
        runUrl: r.html_url,
        sha: r.head_sha.slice(0, 7),
        pr,
        title,
        deployedAt,
        leadTimeMs: Math.max(0, deployedAt - firstCommit),
        workflowFailed: r.conclusion === "failure",
      };
    });

  // Mark failed changes and find what restored them
  for (const d of deploys) {
    const revertPr = d.pr ? revertOf.get(d.pr.number) : null;
    d.revertedBy = revertPr || null;
    d.failed = d.workflowFailed || Boolean(revertPr);
    d.restoredAt = null;
    d.restoredBy = null;
    if (!d.failed) continue;

    let fix = null;
    if (revertPr) fix = deploys.find((x) => x.pr && x.pr.number === revertPr.number && x.deployedAt >= d.deployedAt);
    if (!fix) fix = deploys.find((x) => x.deployedAt > d.deployedAt && !x.workflowFailed);
    if (fix) {
      d.restoredAt = fix.deployedAt;
      d.restoredBy = fix;
      d.restoreMs = fix.deployedAt - d.deployedAt;
    }
  }

  const n = deploys.length;
  const failed = deploys.filter((d) => d.failed);
  const restored = failed.filter((d) => d.restoredAt);
  const spanMs = n ? Math.max(DAY, now - deploys[0].deployedAt) : 0;

  return {
    deploys,
    summary: {
      deploymentCount: n,
      periodDays: spanMs / DAY,
      deploysPerDay: n ? n / (spanMs / DAY) : 0,
      deploysPerWeek: n ? n / (spanMs / (7 * DAY)) : 0,
      medianLeadTimeMs: median(deploys.map((d) => d.leadTimeMs)),
      changeFailureRate: n ? failed.length / n : null,
      failedCount: failed.length,
      medianTimeToRestoreMs: median(restored.map((d) => d.restoreMs)),
      unrestoredCount: failed.length - restored.length,
    },
  };
}

function formatDuration(ms) {
  if (ms === null || ms === undefined) return "n/a";
  const min = ms / 60000;
  if (min < 1) return `${Math.round(ms / 1000)} s`;
  if (min < 60) return `${Math.round(min)} min`;
  const h = min / 60;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} days`;
}

// ---------------------------------------------------------------- browser part

async function ghGet(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers: { Accept: "application/vnd.github+json" } });
  if (!res.ok) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    if ((res.status === 403 || res.status === 429) && remaining === "0") {
      const reset = new Date(Number(res.headers.get("x-ratelimit-reset")) * 1000);
      throw new Error(`GitHub's hourly limit for anonymous requests from your network is used up. Try again after ${reset.toLocaleTimeString()}.`);
    }
    if (res.status === 403 || res.status === 429) {
      throw new Error("GitHub refused the request (HTTP " + res.status + "), most likely the hourly limit for anonymous requests. Wait a while and press Refresh.");
    }
    throw new Error(`GitHub API ${res.status} for ${path}`);
  }
  return res.json();
}

async function loadGithubData() {
  const { owner, repo, workflowFile, branch } = DORA_CONFIG;
  const base = `/repos/${owner}/${repo}`;
  const [runsResp, pulls] = await Promise.all([
    ghGet(`${base}/actions/workflows/${workflowFile}/runs?branch=${branch}&event=push&status=completed&per_page=100`),
    ghGet(`${base}/pulls?state=closed&per_page=100`),
  ]);
  const runs = runsResp.workflow_runs || [];
  const deployedShas = new Set(runs.map((r) => r.head_sha));
  const needed = pulls.filter((p) => p.merged_at && deployedShas.has(p.merge_commit_sha));
  const firstCommitDates = {};
  await Promise.all(needed.map(async (p) => {
    const commits = await ghGet(`${base}/pulls/${p.number}/commits?per_page=100`);
    const dates = commits.map((c) => new Date(c.commit.author.date).getTime());
    if (dates.length) firstCommitDates[p.number] = new Date(Math.min(...dates)).toISOString();
  }));
  return { runs, pulls, firstCommitDates, fetchedAt: new Date().toISOString() };
}

function readCache() {
  try {
    const raw = sessionStorage.getItem(DORA_CONFIG.cacheKey);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (Date.now() - new Date(cached.fetchedAt).getTime() > DORA_CONFIG.cacheMinutes * 60000) return null;
    return cached;
  } catch { return null; }
}

function writeCache(data) {
  try { sessionStorage.setItem(DORA_CONFIG.cacheKey, JSON.stringify(data)); } catch { /* storage unavailable: fine */ }
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return node;
}

function render(result, fetchedAt) {
  const s = result.summary;
  const pct = s.changeFailureRate === null ? "n/a" : `${Math.round(s.changeFailureRate * 100)}%`;
  const tiles = [
    ["Deployment frequency", s.deploysPerWeek >= 1 ? `${s.deploysPerWeek.toFixed(1)} / week` : `${s.deploysPerDay.toFixed(2)} / day`,
      `${s.deploymentCount} production deploys in ${s.periodDays.toFixed(1)} days`],
    ["Lead time for changes", formatDuration(s.medianLeadTimeMs), "median: first commit to live in production"],
    ["Change failure rate", pct, `${s.failedCount} of ${s.deploymentCount} deploys needed a rollback or failed checks`],
    ["Time to restore", formatDuration(s.medianTimeToRestoreMs),
      s.unrestoredCount ? `median, ${s.unrestoredCount} failure(s) not yet restored` : "median: failed deploy to fixed deploy"],
  ];
  const grid = document.getElementById("tiles");
  grid.replaceChildren(...tiles.map(([label, value, note]) =>
    el("div", { class: "tile" }, el("div", { class: "tile-label" }, label), el("div", { class: "tile-value" }, value), el("div", { class: "tile-note" }, note))));

  const rows = [...result.deploys].reverse().map((d) => {
    let status = "OK";
    let cls = "ok";
    if (d.failed) {
      cls = "bad";
      status = d.revertedBy ? `Rolled back by PR #${d.revertedBy.number}` : "Workflow failed";
      if (d.restoreMs !== undefined) status += ` (restored in ${formatDuration(d.restoreMs)})`;
    }
    const change = d.pr ? `PR #${d.pr.number}: ${d.title}` : `${d.title} (direct push)`;
    return el("tr", {},
      el("td", {}, d.deployedAt.toLocaleString()),
      el("td", {}, el("a", { href: d.runUrl, target: "_blank", rel: "noopener" }, d.sha)),
      el("td", {}, change),
      el("td", {}, formatDuration(d.leadTimeMs)),
      el("td", { class: `status ${cls}` }, status));
  });
  document.getElementById("deploy-rows").replaceChildren(...rows);
  document.getElementById("updated").textContent = `Data from GitHub, fetched ${new Date(fetchedAt).toLocaleString()}.`;
  document.getElementById("error").hidden = true;
  document.getElementById("content").hidden = false;
}

async function main(force = false) {
  const status = document.getElementById("updated");
  status.textContent = "Loading delivery data from GitHub…";
  try {
    let data = force ? null : readCache();
    if (!data) {
      data = await loadGithubData();
      writeCache(data);
    }
    render(computeDora({ ...data, now: new Date() }), data.fetchedAt);
  } catch (err) {
    const box = document.getElementById("error");
    box.textContent = `Could not load metrics: ${err.message}`;
    box.hidden = false;
    status.textContent = "";
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { computeDora, revertedPrNumber, formatDuration, median };
} else {
  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("refresh").addEventListener("click", () => main(true));
    main();
  });
}
