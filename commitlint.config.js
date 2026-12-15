// Conventional Commits (https://www.conventionalcommits.org): `type(scope)?: subject`.
// Checked locally by the commit-msg hook and in CI for every commit of a PR.
module.exports = {
  extends: ['@commitlint/config-conventional'],
};
