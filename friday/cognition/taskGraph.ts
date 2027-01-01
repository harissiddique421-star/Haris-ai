/** Unique ids, known dependencies, no task that waits for itself. Shared by goals and missions; no Node imports, so the phone can use it too. */
export function validateTaskGraph(tasks: Array<{ id: string; dependsOn: string[] }>): void {
  if (new Set(tasks.map((task) => task.id)).size !== tasks.length) {
    throw new Error("Goal task IDs must be unique.");
  }
  const taskIds = new Set(tasks.map((task) => task.id));
  for (const task of tasks) {
    const unknownDependency = task.dependsOn.find((dependency) => !taskIds.has(dependency));
    if (unknownDependency) throw new Error(`Task '${task.id}' depends on unknown task '${unknownDependency}'.`);
    if (task.dependsOn.includes(task.id)) throw new Error(`Task '${task.id}' cannot depend on itself.`);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const visit = (id: string) => {
    if (visiting.has(id)) throw new Error(`Goal plan contains a dependency cycle at '${id}'.`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of byId.get(id)?.dependsOn || []) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  };
  for (const task of tasks) visit(task.id);
}
