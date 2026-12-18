const { ValidationError, NotFoundError } = require('../errors/AppError');
const { getRepositories } = require('../repositories');
const { parseId, parseOptionalRef, requireText, parsePage } = require('./validation');
const logger = require('../utils/logger');

const ALLOWED_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];

const VALID_TRANSITIONS = {
  TODO: ['IN_PROGRESS'],
  IN_PROGRESS: ['DONE'],
  DONE: [],
};

// One page of tasks: { items, nextAfter, limit }.
const fetchTasks = async (rawQuery) => {
  const page = parsePage(rawQuery);
  const { taskRepo } = getRepositories();
  const result = await taskRepo.list(page);
  logger.info(
    `[service] fetchTasks: ${result.items.length} task(s) after id ${page.after}` +
      (result.nextAfter === null ? ' (last page)' : '')
  );
  return { ...result, limit: page.limit };
};

const addTask = async ({ title, projectId }) => {
  const cleanTitle = requireText(title, 'Task title');
  const cleanProjectId = parseOptionalRef(projectId, 'projectId');
  const { taskRepo } = getRepositories();
  const task = await taskRepo.create({
    title: cleanTitle,
    projectId: cleanProjectId,
    status: 'TODO',
  });
  logger.info(`[service] addTask: created task ${task.id} (project ${task.projectId ?? 'none'})`);
  return task;
};

const updateTaskStatus = async (rawId, newStatus) => {
  const id = parseId(rawId, 'task');
  if (!ALLOWED_STATUSES.includes(newStatus)) {
    throw new ValidationError(
      `Invalid status: ${newStatus}. Allowed values: ${ALLOWED_STATUSES.join(', ')}`
    );
  }

  const { taskRepo } = getRepositories();
  const existingTask = await taskRepo.findById(id);
  if (!existingTask) {
    throw new NotFoundError(`Task with id ${id} not found`);
  }

  const allowedNext = VALID_TRANSITIONS[existingTask.status] || [];
  if (!allowedNext.includes(newStatus)) {
    throw new ValidationError(
      `Invalid status transition from ${existingTask.status} to ${newStatus}. Allowed: ${allowedNext.join(', ') || 'none'}`
    );
  }

  const updated = await taskRepo.updateStatus(id, newStatus);
  logger.info(`[service] updateTaskStatus: task ${id} ${existingTask.status} -> ${newStatus}`);
  return updated;
};

module.exports = {
  fetchTasks,
  addTask,
  updateTaskStatus,
};
