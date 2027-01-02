// Compatibility facade for pure helpers; keep this export surface stable for tests/consumers.

const paths = require("./paths.js");
const text = require("./text.js");
const models = require("./models.js");
const tasks = require("./tasks.js");

module.exports = {
  isWindowsDrivePath: paths.isWindowsDrivePath,
  isWindowsStylePath: paths.isWindowsStylePath,
  canonicalPath: paths.canonicalPath,
  pathRoot: paths.pathRoot,
  samePath: paths.samePath,
  pathsOverlap: paths.pathsOverlap,
  leafName: paths.leafName,
  parseApiLocation: paths.parseApiLocation,
  fold: text.fold,
  initialOf: text.initialOf,
  deriveTitle: text.deriveTitle,
  previewText: text.previewText,
  modelKeyOf: models.modelKeyOf,
  projectKeyOf: models.projectKeyOf,
  modelCacheKey: models.modelCacheKey,
  variantLabel: models.variantLabel,
  snapshotModel: models.snapshotModel,
  normalizeModels: models.normalizeModels,
  hasBusyConflict: tasks.hasBusyConflict,
  compareQueued: tasks.compareQueued,
  normalizeQueued: tasks.normalizeQueued,
  appendToQueue: tasks.appendToQueue,
  moveQueuedTask: tasks.moveQueuedTask,
  compareTasksInColumn: tasks.compareTasksInColumn,
  homeTaskOrder: tasks.homeTaskOrder,
};
