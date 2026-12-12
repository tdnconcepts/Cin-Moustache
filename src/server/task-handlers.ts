import "server-only";
/**
 * Point unique d'enregistrement des gestionnaires de tâches de fond : chaque section enregistre les siens
 * au chargement de son module. Importé par instrumentation.ts (travailleur) et par l'API d'administration.
 */
import "./lab/tasks";
import "./marketing/tasks";
import "./production/tasks";
