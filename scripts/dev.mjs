// Chạy song song client (:3000), admin (:3001) và server (:4000). Ctrl+C dừng tất cả.
import { spawn } from "node:child_process";

const apps = [
  ["client", "\x1b[31m"],
  ["admin", "\x1b[34m"],
  ["server", "\x1b[32m"],
];
const procs = apps.map(([name, color]) => {
  const p = spawn("npm", ["run", "dev", "--prefix", name], { shell: true, stdio: ["ignore", "pipe", "pipe"] });
  const tag = `${color}[${name}]\x1b[0m `;
  const pipe = (s) => s.on("data", (d) => process.stdout.write(d.toString().split("\n").filter(Boolean).map((l) => tag + l).join("\n") + "\n"));
  pipe(p.stdout);
  pipe(p.stderr);
  p.on("exit", (code) => console.log(`${tag}exited (${code})`));
  return p;
});
const stop = () => { procs.forEach((p) => p.kill()); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
