// Starts the Flask API with the project's .venv Python, so npm start works
// without activating the environment first.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const venv = fileURLToPath(new URL("../../.venv/", import.meta.url));
const python = [`${venv}Scripts/python.exe`, `${venv}bin/python`].find(existsSync)
  ?? (process.platform === "win32" ? "python" : "python3");

const api = spawn(python, ["-m", "flask", "--app", "hdbms.api:create_app", "run",
  "--host", "127.0.0.1", "--port", "5000"], { stdio: "inherit" });
api.on("error", (error) => {
  console.error(`Could not start Flask with ${python}: ${error.message}`);
  process.exit(1);
});
api.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => api.kill(signal));
