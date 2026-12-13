const {
  createProject,
  getProjects,
  getProjectById,
  deleteProject,
} = require('../services/projectsService');
const { sendPage } = require('./pagination');

const handleCreateProject = async (req, res) => {
  const { name, userId, initialTasks } = req.body ?? {};
  const { project, replayed } = await createProject(
    { name, userId, initialTasks },
    { idempotencyKey: req.get('Idempotency-Key') }
  );
  if (replayed) res.set('Idempotent-Replayed', 'true');
  res.status(201).json(project);
};

const handleGetProjects = async (req, res) => {
  sendPage(req, res, await getProjects(req.query));
};

const handleGetProjectById = async (req, res) => {
  const project = await getProjectById(req.params.id);
  res.status(200).json(project);
};

const handleDeleteProject = async (req, res) => {
  await deleteProject(req.params.id);
  res.status(204).send();
};

module.exports = {
  handleCreateProject,
  handleGetProjects,
  handleGetProjectById,
  handleDeleteProject,
};
