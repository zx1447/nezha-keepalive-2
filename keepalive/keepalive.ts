"use node";

import { api } from "encore.dev/api";
import { cronJobs } from "encore.dev/cron";
import https from "https";
import http from "http";

const TARGETS = [
  "https://indextupian.kubeletto.app/api/v1/status",
  "https://staging-nezha-encore-nx5i.encr.app/nezha/status",
  "https://freestyle.zxyalist.dpdns.org/api/v1/status",
  "https://indextupian.kubeletto.app/start-nz",
];

interface PingResult {
  url: string;
  status: number;
  time: number;
  ok: boolean;
  error?: string;
}

function ping(url: string, method: string = "GET"): Promise<PingResult> {
  return new Promise((resolve) => {
    const start = Date.now();
    const mod = url.startsWith("https") ? https : http;
    const req = mod.request(url, { method, timeout: 15000, rejectUnauthorized: false } as any, (res) => {
      res.resume();
      resolve({ url, status: res.statusCode || 0, time: Date.now() - start, ok: (res.statusCode || 0) < 500 });
    });
    req.on("error", (e) => resolve({ url, status: 0, time: Date.now() - start, ok: false, error: e.message }));
    req.on("timeout", () => { req.destroy(); resolve({ url, status: 0, time: Date.now() - start, ok: false, error: "timeout" }); });
    req.end();
  });
}

const crons = cronJobs();

crons.interval("keepalive-ping", { minutes: 5 }, async () => {
  console.log("[KeepAlive] ping cycle");
  for (const url of TARGETS) {
    const r = await ping(url);
    console.log(`[KeepAlive] ${url} -> ${r.status} (${r.time}ms)`);
  }
});

export const pingAll = api(
  { expose: true, method: "GET", path: "/ping" },
  async (): Promise<{ results: PingResult[] }> => {
    const results: PingResult[] = [];
    for (const url of TARGETS) {
      results.push(await ping(url));
    }
    return { results };
  }
);

export default crons;
