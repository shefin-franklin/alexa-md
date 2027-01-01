// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const fs = require("fs").promises;
const path = require("path");
const axios = require("axios");
const simpleGit = require("simple-git");
const { spawn } = require("child_process");
const config = require("../../config");
const platform = require("../platform");
const renderDeploy = require("./render-api");
const herokuDeploy = require("./heroku-api");
const localPackageJson = require("../../package.json");

const semver = require("semver");
const BRANCH = "alexa-md-readable-services";
const REMOTE = `origin/${BRANCH}`;
const REPO_URL = "https://github.com/shefin-franklin/alexa-md.git";
const REMOTE_PACKAGE_URL =
  `https://raw.githubusercontent.com/shefin-franklin/alexa-md/${BRANCH}/package.json`;

const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies", "resolutions", "overrides"];

function parsePackage(raw) {
  try {
    return JSON.parse(String(raw));
  } catch (_) {
    return null;
  }
}
const depsOf = (pkg) => pkg && JSON.stringify(DEP_FIELDS.map((f) => pkg[f] || null));

function isNewerVersion(remote, local) {
  return Boolean(semver.valid(remote) && semver.valid(local) && semver.gt(remote, local));
}

// a stalled fetch would hold the auto-update lock forever
const GIT_SILENCE_MS = 10 * 60 * 1000;

const NOTE_FILE = path.join(process.cwd(), ".update-note.json");

function writeUpdateNote(version, commits = []) {
  const lines = commits.slice(0, 10).map((c) => c.message);
  require("fs").writeFileSync(NOTE_FILE, JSON.stringify({ version, commits: lines }));
}

function takeUpdateNote() {
  try {
    const note = JSON.parse(require("fs").readFileSync(NOTE_FILE, "utf8"));
    require("fs").unlinkSync(NOTE_FILE);
    return note.version === require("../../package.json").version ? note : null;
  } catch (_) {
    return null;
  }
}

function runYarnInstall() {
  return new Promise((resolve, reject) => {
    const child = spawn("yarn", ["install"], { cwd: process.cwd(), stdio: "inherit" });
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`yarn install exited with code ${code}`)),
    );
    child.on("error", reject);
  });
}

function changedPaths(status) {
  const out = new Set();
  for (const file of status?.files || []) {
    if (file.index === "?" && file.working_dir === "?") continue;
    out.add(file.path);
    if (file.from) out.add(file.from);
  }
  for (const key of ["modified", "created", "deleted", "conflicted", "staged"]) {
    for (const p of status?.[key] || []) out.add(p);
  }
  for (const r of status?.renamed || []) {
    out.add(r.to);
    out.add(r.from);
  }
  return [...out].filter(Boolean).map((p) => p.replace(/\\/g, "/").replace(/^"|"$/g, ""));
}

function createUpdater(overrides = {}) {
  const deps = {
    git: simpleGit({ timeout: { block: GIT_SILENCE_MS } }),
    axios,
    renderDeploy,
    herokuDeploy,
    config,
    localVersion: localPackageJson.version,
    runYarnInstall,
    isGitRepo: async () => {
      try {
        await fs.access(path.join(process.cwd(), ".git"));
        return true;
      } catch (_) {
        return false;
      }
    },
    moveAside: (file) => fs.rename(file, `${file}.bak`),
    removeGitDir: () => fs.rm(path.join(process.cwd(), ".git"), { recursive: true, force: true }),
    ...overrides,
  };

  async function getRemoteVersion() {
    try {
      const response = await deps.axios.get(`${REMOTE_PACKAGE_URL}?t=${Date.now()}`, {
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      });
      return response.data.version;
    } catch (error) {
      throw new Error("Failed to fetch remote version");
    }
  }

  async function getFetchedVersion() {
    try {
      const raw = await deps.git.show([`${REMOTE}:package.json`]);
      const version = JSON.parse(String(raw)).version;
      if (version) return version;
    } catch (_) {}
    return getRemoteVersion();
  }

  async function fetchCommits() {
    await deps.git.fetch("origin", `${BRANCH}:refs/remotes/${REMOTE}`);
    return deps.git.log([`HEAD..${REMOTE}`]);
  }

  async function check() {
    const commits = await fetchCommits();
    const remoteVersion = await getFetchedVersion();
    const localVersion = deps.localVersion;
    const hasCommits = commits.total > 0;
    const versionChanged = remoteVersion !== localVersion;
    return {
      commits,
      localVersion,
      remoteVersion,
      hasCommits,
      versionChanged,
      isStable: hasCommits && versionChanged,
      isBeta: hasCommits && !versionChanged,
    };
  }

  async function dirtyFiles() {
    const status = await deps.git.status();
    return changedPaths(status);
  }

  // untracked files the pull would overwrite make git abort, so rename them to .bak
  async function clearCollisions() {
    const status = await deps.git.status();
    const untracked = (status?.files || [])
      .filter((f) => f.index === "?" && f.working_dir === "?")
      .map((f) => f.path.replace(/\\/g, "/").replace(/^"|"$/g, ""));
    if (!untracked.length) return [];
    const incoming = String(await deps.git.diff(["--name-only", "--diff-filter=A", "HEAD", REMOTE]))
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const moved = [];
    for (const file of untracked) {
      const hit = file.endsWith("/")
        ? incoming.some((i) => i.startsWith(file))
        : incoming.includes(file);
      if (!hit) continue;
      const target = file.replace(/\/$/, "");
      await deps.moveAside(target);
      moved.push(target);
    }
    return moved;
  }

  async function depsChanged(from, to) {
    const changed = String(await deps.git.diff([from, to, "--name-only"])).split("\n").map((f) => f.trim());
    if (changed.includes("yarn.lock")) return true;
    if (!changed.includes("package.json")) return false;
    const [a, b] = await Promise.all(
      [from, to].map((rev) => deps.git.show([`${rev}:package.json`]).then(parsePackage, () => null)),
    );
    return !a || !b || depsOf(a) !== depsOf(b);
  }

  // Only attach an archive to a release whose version is known.
  async function adoptZip() {
    if (await deps.isGitRepo()) return true;
    try {
      const git = deps.git;
      await git.raw(["init"]);
      await git.raw(["symbolic-ref", "HEAD", `refs/heads/${BRANCH}`]);
      await git.raw(["remote", "add", "origin", REPO_URL]);
      await git.raw(["fetch", "--filter=blob:none", "origin", `${BRANCH}:refs/remotes/${REMOTE}`]);
      const touched = String(await git.raw(["log", "--format=%H", "-n", "300", REMOTE, "--", "package.json"]))
        .split("\n")
        .filter(Boolean);
      let base;
      for (const hash of touched) {
        const pkg = parsePackage(await git.show([`${hash}:package.json`]).catch(() => ""));
        if (pkg?.version === deps.localVersion) {
          base = hash;
          break;
        }
      }
      if (!base) throw new Error("No matching Alexa MD release found");
      await git.raw(["reset", "--mixed", base]);
      await git.raw(["branch", `--set-upstream-to=${REMOTE}`, BRANCH]);
      return true;
    } catch (err) {
      console.error("Could not set up git for updates:", err.message);
      await deps.removeGitDir().catch(() => {});
      return false;
    }
  }

  // reset --hard drops local edits, so refuse unless forced
  async function applyLocal({ force = false, install = true } = {}) {
    const dirty = await dirtyFiles();
    if (dirty.length > 0 && !force) return { updated: false, dirty };
    await deps.git.fetch("origin", `${BRANCH}:refs/remotes/${REMOTE}`);
    if (!install) {
      if (await depsChanged("HEAD", REMOTE)) return { updated: false, dirty: [], needsInstall: true };
    }

    const before = await deps.git.revparse(["HEAD"]).catch(() => null);
    if (force && dirty.length) await deps.git.reset("hard", ["HEAD"]);
    const moved = await clearCollisions();
    await deps.git.merge(["--ff-only", REMOTE]);

    let installed = false;
    let installError = null;
    if (before && install) {
      try {
        if (await depsChanged(before, "HEAD")) {
          console.log("📦 dependencies changed, running yarn install...");
          await deps.runYarnInstall();
          console.log("✅ yarn install completed");
          installed = true;
        }
      } catch (err) {
        installError = err.message;
        console.error("⚠️  Could not install modules:", err.message);
      }
    }
    return { updated: true, dirty, installed, installError, moved };
  }

  // null when no api key lets the host rebuild the bot
  function deployHost() {
    const { RENDER_API_KEY, HEROKU_API_KEY, HEROKU_APP_NAME } = deps.config;
    const { name, label } = platform.current();
    if (name === "render" && RENDER_API_KEY) return label;
    // the template has no worker, a build could stop that dyno
    const onWeb = String(process.env.DYNO || "").startsWith("web.");
    if (name === "heroku" && onWeb && HEROKU_API_KEY && HEROKU_APP_NAME) return label;
    return null;
  }

  async function deployOnHost() {
    const { RENDER_API_KEY, HEROKU_API_KEY, HEROKU_APP_NAME } = deps.config;
    if (platform.current().name === "heroku") await deps.herokuDeploy(HEROKU_APP_NAME, HEROKU_API_KEY);
    else await deps.renderDeploy(process.env.RENDER_SERVICE_ID, RENDER_API_KEY);
  }

  async function resetVersion(version) {
    const file = path.join(process.cwd(), "package.json");
    const raw = await fs.readFile(file, "utf8");
    await fs.writeFile(file, raw.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${version}"`));
    deps.localVersion = version;
  }

  function describeDirty(files) {
    const shown = files.slice(0, 10).map((f) => `• ${f}`).join("\n");
    const more = files.length > 10 ? `\n…and ${files.length - 10} more` : "";
    return `${shown}${more}`;
  }

  return {
    deps,
    isGitRepo: () => deps.isGitRepo(),
    adoptZip,
    depsChanged,
    getRemoteVersion,
    fetchCommits,
    check,
    dirtyFiles,
    applyLocal,
    deployHost,
    deployOnHost,
    describeDirty,
    resetVersion,
  };
}

module.exports = { createUpdater, changedPaths, updater: createUpdater(), REMOTE_PACKAGE_URL, writeUpdateNote, takeUpdateNote, isNewerVersion };
