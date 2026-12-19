// Load scenarios (spec.md §5). Each entry builds ONE request; `mixed` picks one
// of the others by weight, which models the typical traffic of the service.
const { settings } = require('./common');

const rand = (n) => 1 + Math.floor(Math.random() * n);
const { projects } = settings;

// Task numbers inside a project that seed.js creates as TODO (7, 8, 9, 17, 18, 19, …).
const TODO_SLOTS = Array.from({ length: settings.tasksPerProject }, (_, i) => i + 1).filter(
  (t) => t % 10 >= 7
);
let statusCursor = 0;

const json = (method, path, body) => ({
  method,
  path,
  headers: { 'content-type': 'application/json' },
  body: body && JSON.stringify(body),
});

const REQUESTS = {
  'list-projects': () => json('GET', '/projects'),
  'get-project': () => json('GET', `/projects/${rand(projects)}`),
  'list-tasks': () => json('GET', '/tasks'),
  // keyset pagination: a page deep in the table must cost the same as the first
  'list-tasks-deep': () => json('GET', `/tasks?after=${rand(projects * settings.tasksPerProject)}`),
  'list-projects-deep': () => json('GET', `/projects?after=${rand(projects)}`),
  // Moves the next TODO task to IN_PROGRESS. seed.js gives task t of a project the status
  // TODO when t % 10 >= 7 and tasks get ids (p - 1) * tasksPerProject + t in insert order,
  // so every request takes a fresh TODO task and the transition is always allowed.
  'change-status': () => {
    const k = statusCursor++;
    const p = 1 + Math.floor(k / TODO_SLOTS.length);
    const t = TODO_SLOTS[k % TODO_SLOTS.length];
    return json('PATCH', `/tasks/${(p - 1) * settings.tasksPerProject + t}/status`, {
      status: 'IN_PROGRESS',
    });
  },
  'create-task': () => json('POST', '/tasks', { title: 'load', projectId: rand(projects) }),
  'create-project': () =>
    json('POST', '/projects', {
      name: 'load',
      initialTasks: [{ title: 'a' }, { title: 'b' }, { title: 'c' }],
    }),
};

// Weights in percent, from the typical traffic described in spec.md §5 (Load Scenarios).
const MIX = [
  ['get-project', 50],
  ['list-tasks', 20],
  ['change-status', 15],
  ['create-task', 14],
  ['list-projects', 0.9],
  ['create-project', 0.1],
];

REQUESTS.mixed = () => {
  let r = Math.random() * 100;
  for (const [name, weight] of MIX) {
    if ((r -= weight) < 0) return REQUESTS[name]();
  }
  return REQUESTS[MIX[0][0]]();
};

// Called after every re-seed: the TODO tasks are fresh again, so start from the first one.
const resetState = () => {
  statusCursor = 0;
};

// Only measured inside `mixed`: alone it sends ~4000 req/s and runs out of the 30 000
// TODO tasks within seconds, after which it would measure fast 404s instead.
const MIX_ONLY = ['change-status'];

module.exports = { REQUESTS, MIX, MIX_ONLY, resetState };
