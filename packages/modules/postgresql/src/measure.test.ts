import fs from "node:fs";
import os from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { PostgreSqlContainer as Before } from "./before-container";
import { PostgreSqlContainer as After } from "./postgresql-container";

const host = () => {
  const v = fs.readFileSync("/proc/stat", "utf8").split("\n")[0].trim().split(/\s+/).slice(1, 9).map(Number);
  return { idle: v[3] + v[4], total: v.reduce((a, b) => a + b) };
};

it("measures idle CPU", { timeout: 1_500_000, retry: 0 }, async () => {
  const rows: string[] = [];
  for (const image of ["postgres:18.7-alpine", "postgres:18"]) {
    await (await new After(image).start()).stop();
    for (let i = 0; i < 4; i++) {
      for (const [variant, Container] of [
        ["before", Before],
        ["after", After],
      ] as const) {
        const t = Date.now();
        const c = await new Container(image).start();
        const startMs = Date.now() - t;
        const cpu = async () =>
          Number((await c.exec(["cat", "/sys/fs/cgroup/cpu.stat"])).output.match(/usage_usec (\d+)/)?.[1]);
        await sleep(5000);
        const [a, h, t0] = [await cpu(), host(), Date.now()];
        await sleep(30_000);
        const [h2, b] = [host(), await cpu()];
        const dt = Date.now() - t0;
        const containerPct = ((b - a) / 1000 / dt) * 100;
        const hostPct = (1 - (h2.idle - h.idle) / (h2.total - h.total)) * os.cpus().length * 100;
        rows.push(
          `${image} ${variant} start=${startMs}ms container=${containerPct.toFixed(2)}% host=${hostPct.toFixed(1)}% of one core`
        );
        await c.stop();
      }
    }
  }
  throw new Error(`RESULTS\n${rows.join("\n")}`);
});
