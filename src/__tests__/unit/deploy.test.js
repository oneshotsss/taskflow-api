// Unit tests for the deploy-facing endpoints: GET /version source and GET /ready.
const { resolveVersion, readGitHead } = require('../../version');
const { createReadinessHandler, state } = require('../../health');

describe('resolveVersion', () => {
  const noGit = () => null;

  it('prefers GIT_SHA baked into the image by CI', () => {
    expect(resolveVersion({ GIT_SHA: 'aaa', RENDER_GIT_COMMIT: 'bbb' }, () => 'ccc')).toBe('aaa');
  });

  it('falls back to the commit Render deployed, then to the git checkout', () => {
    expect(resolveVersion({ RENDER_GIT_COMMIT: 'bbb' }, () => 'ccc')).toBe('bbb');
    expect(resolveVersion({ GIT_SHA: '' }, () => 'ccc')).toBe('ccc');
  });

  it('answers "unknown" instead of failing when nothing is known', () => {
    expect(resolveVersion({}, noGit)).toBe('unknown');
  });

  it('reads a full 40-char SHA from a git checkout', () => {
    expect(readGitHead()).toMatch(/^[0-9a-f]{40}$/);
  });

  it('returns null when git is missing (production image has no .git)', () => {
    const exec = () => {
      throw new Error('git: not found');
    };
    expect(readGitHead(exec)).toBeNull();
  });
});

describe('GET /ready handler', () => {
  const call = async (opts) => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    await createReadinessHandler(opts)({}, res);
    return { code: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
  };
  afterEach(() => {
    state.shuttingDown = false;
  });

  it('is ready without a DB check in memory mode', async () => {
    const ping = jest.fn();
    expect(await call({ repoType: 'memory', ping })).toEqual({
      code: 200,
      body: { status: 'READY', repoType: 'memory' },
    });
    expect(ping).not.toHaveBeenCalled();
  });

  it('is ready when PostgreSQL answers, and reports background migrations', async () => {
    const out = await call({
      repoType: 'postgres',
      ping: jest.fn().mockResolvedValue({}),
      migrationStatus: { data: 'done', indexes: 'running' },
    });
    expect(out).toEqual({
      code: 200,
      body: {
        status: 'READY',
        repoType: 'postgres',
        migrations: { schema: 'done', data: 'done', indexes: 'running' },
      },
    });
  });

  it('answers 503 when the database is unreachable, so no traffic is routed here', async () => {
    const out = await call({
      repoType: 'postgres',
      ping: jest.fn().mockRejectedValue(new Error()),
    });
    expect(out).toEqual({
      code: 503,
      body: { status: 'NOT_READY', reason: 'database unreachable' },
    });
  });

  it('answers 503 while shutting down (old instance is being drained)', async () => {
    state.shuttingDown = true;
    const ping = jest.fn();
    expect(await call({ repoType: 'postgres', ping })).toEqual({
      code: 503,
      body: { status: 'NOT_READY', reason: 'shutting down' },
    });
    expect(ping).not.toHaveBeenCalled();
  });
});
