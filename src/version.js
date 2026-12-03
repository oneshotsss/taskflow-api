// Which commit is this process running? Resolved ONCE at start-up (not per request).
//   1. GIT_SHA            — baked into the Docker image by CI (`--build-arg GIT_SHA=...`)
//   2. RENDER_GIT_COMMIT  — set by the staging host (Render) for the deployed commit
//   3. `git rev-parse HEAD` — local development from a git checkout
// GET /version returns it; the CD workflow polls it to prove the deploy landed.
const { execSync } = require('node:child_process');

const readGitHead = (exec = execSync) => {
  try {
    return exec('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return null; // no git in the container, or not a checkout
  }
};

const resolveVersion = (env = process.env, gitHead = readGitHead) =>
  env.GIT_SHA || env.RENDER_GIT_COMMIT || gitHead() || 'unknown';

module.exports = { resolveVersion, readGitHead };
