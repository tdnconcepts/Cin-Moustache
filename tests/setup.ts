import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// Base et fichiers isolés par fichier de test ; simulation instantanée ; aucun fournisseur réel.
process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "mypetmovie-test-"));
process.env.MOCK_IMAGE_LATENCY_MS = "0";
process.env.MOCK_VIDEO_LATENCY_MS = "0";
process.env.MOCK_FAILURE_RATE = "0";
process.env.GENERATION_PROVIDER = "mock";
process.env.PAYMENT_PROVIDER = "mock";
process.env.EMAIL_PROVIDER = "mock";
process.env.APP_URL = "http://localhost:3000";
process.env.VIDEO_GENERATION_PROVIDER = "mock";
