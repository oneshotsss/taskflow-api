// Integration tests: app + real PostgreSQL, separate database (see test/integrationEnv.js).
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.int.test.js'],
  setupFiles: ['<rootDir>/test/setup.integration.js'],
  globalSetup: '<rootDir>/test/globalSetup.integration.js',
  // Test files share one database, so run them one after another.
  maxWorkers: 1,
  // Coverage of the code only a real database can exercise (SQL, transactions, migrations).
  // (src/db/migrate.js runs in globalSetup, outside the instrumented test
  // process; the E2E suite proves it by starting the server on an empty DB.)
  collectCoverageFrom: [
    // SQL of the store library (compiled from packages/task-store/src/postgres)
    'packages/task-store/dist/postgres/**/*.js',
    'src/repositories/index.js',
    'src/db/query.js',
    'src/db/migrations.js',
    'src/db/seed.js',
  ],
  coverageDirectory: 'coverage/integration',
  coverageReporters: ['text-summary', 'text', 'html'],
  coverageThreshold: {
    './packages/task-store/dist/postgres/**/*.js': { branches: 85, lines: 100 },
    './src/db/migrations.js': { branches: 80, lines: 90 },
  },
};
