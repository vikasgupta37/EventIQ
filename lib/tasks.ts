import { AppError } from "./app-error";
import type { EventState, Task } from "./types";
import { taskPatchSchema, taskSchema } from "./validation";

function checkCompletion(tasks: Task[], task: Task) {
  if (
    task.status === "Completed" &&
    task.dependencies.some(
      (id) =>
        tasks.find((candidate) => candidate.id === id)?.status !== "Completed",
    )
  )
    throw new AppError(409, "Complete this task's dependencies first.");
}

export function addTask(state: EventState, id: string, input: unknown) {
  const task = { ...taskSchema.parse(input), id, generated: false };
  checkCompletion(state.tasks, task);
  state.tasks.push(task);
}

export function updateTask(state: EventState, id: string, input: unknown) {
  const task = state.tasks.find((candidate) => candidate.id === id);
  if (!task) throw new AppError(404, "Task not found.");
  const patch = taskPatchSchema.parse(input);
  if (patch.status !== undefined || patch.dependencies !== undefined)
    checkCompletion(state.tasks, { ...task, ...patch });
  if (
    task.status === "Completed" &&
    patch.status &&
    patch.status !== "Completed" &&
    state.tasks.some(
      (other) =>
        other.status === "Completed" && other.dependencies.includes(id),
    )
  )
    throw new AppError(409, "Reopen the completed dependent tasks first.");
  Object.assign(task, patch);
  if (
    Object.keys(patch).some((field) => field !== "status" && field !== "owner")
  )
    task.customized = true;
}

export function removeTask(state: EventState, id: string) {
  state.suppressedTaskIds.push(id);
  state.tasks = state.tasks.filter((task) => task.id !== id);
  for (const task of state.tasks)
    task.dependencies = task.dependencies.filter(
      (dependency) => dependency !== id,
    );
}

// Resolve prerequisites before dependents, regardless of display or insertion order.
function visitTaskGraph(
  tasks: Task[],
  visitTask: (task: Task, dependencies: Task[]) => void,
) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  if (byId.size !== tasks.length) throw new Error("Task IDs must be unique.");
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function visit(task: Task) {
    if (visiting.has(task.id))
      throw new Error("Task dependencies cannot contain a cycle.");
    if (visited.has(task.id)) return;
    visiting.add(task.id);
    const dependencies = task.dependencies.map((id) => {
      const dependency = byId.get(id);
      if (!dependency) throw new Error("Unknown task dependency.");
      visit(dependency);
      return dependency;
    });
    visitTask(task, dependencies);
    visiting.delete(task.id);
    visited.add(task.id);
  }
  tasks.forEach(visit);
}

export function validateTaskGraph(tasks: Task[], eventDate: string) {
  visitTaskGraph(tasks, (task, dependencies) => {
    if (task.dueDate > eventDate)
      throw new Error("Task deadlines must be on or before the event.");
    if (dependencies.some((dependency) => dependency.dueDate > task.dueDate))
      throw new Error("A task cannot be due before its dependencies.");
  });
}

export function alignTaskDeadlines(tasks: Task[]) {
  const ids = new Set(tasks.map((task) => task.id));
  for (const task of tasks)
    task.dependencies = task.dependencies.filter((id) => ids.has(id));
  visitTaskGraph(tasks, (task, dependencies) => {
    for (const dependency of dependencies)
      if (dependency.dueDate > task.dueDate) task.dueDate = dependency.dueDate;
  });
}
