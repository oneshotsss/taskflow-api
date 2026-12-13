// Load scenarios (spec.md §9). Each entry builds ONE request; `mixed` picks one
// of the others by weight, which models the typical traffic of the service.
const { settings } = require('./common');

const rand = (n) => 1 + Math.floor(Math.random() * n);
const { projects } = settings;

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
  'create-task': () => json('POST', '/tasks', { title: 'load', projectId: rand(projects) }),
  'create-project': () =>
    json('POST', '/projects', {
      name: 'load',
      initialTasks: [{ title: 'a' }, { title: 'b' }, { title: 'c' }],
    }),
};

// Weights in percent. TODO(student): set from your own traffic description in spec.md §9.
const MIX = [
  ['get-project', 60],
  ['create-task', 20],
  ['create-project', 10],
  ['list-projects', 5],
  ['list-tasks', 5],
];

REQUESTS.mixed = () => {
  let r = Math.random() * 100;
  for (const [name, weight] of MIX) {
    if ((r -= weight) < 0) return REQUESTS[name]();
  }
  return REQUESTS[MIX[0][0]]();
};

module.exports = { REQUESTS, MIX };
