/**
 * Démarrage du serveur : lance le travailleur de la file de tâches (production, montage, marketing).
 * Uniquement côté Node.js ; désactivable avec TASK_WORKER=off (ex. second serveur de test).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.TASK_WORKER === "off") return;
  await import("./server/task-handlers");
  const { startWorker } = await import("./server/tasks");
  startWorker();
}
