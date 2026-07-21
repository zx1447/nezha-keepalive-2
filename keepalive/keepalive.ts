"use node";

import { api } from "encore.dev/api";
import { cronJobs } from "encore.dev/cron";
import https from "https";
import http from "http";

// 所有需要保活的探针域名
const TARGETS = [
  "https://indextupian.kubeletto.app/api/v1/status",    // kubeletto
  "https://staging-nezha-encore-nx5i.encr.app/nezha/status", // Encore
  "https://freestyle.zxyalist.dpdns.org/api/v1/status",  // freestyle
  "https://indextupian.kubeletto.app/start-nz",         // kubeletto trigger nezha
  "https://staging-nezha-encore-nx5i.encr.app/nezha/reconnect", // Encore trigger reconnect (POST)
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
      const time = Date.now() - start;
      resolve({ url, status: res.statusCode || 0, time, ok: (res.statusCode || 0) < 500 });
    });
    req.on("error", (e) => {
      resolve({ url, status: 0, time: Date.now() - start, ok: false, error: e.message });
    });
    req.on("timeout", () => {
      req.destroy();
      resolve({ url, status: 0, time: Date.now() - start, ok: false, error: "timeout" });
    });
    req.end();
  });
}

const crons = cronJobs();

// 每 5 分钟 ping 所有探针域名（防止 scale-to-zero）
crons.interval("keepalive-ping", { minutes: 5 }, async () => {
  console.log("[KeepAlive] ping cycle start");
  const results: PingResult[] = [];
  for (const url of TARGETS) {
    const method = url.includes("reconnect") ? "POST" : "GET";
    const r = await ping(url, method);
    results.push(r);
    console.log(`[KeepAlive] ${url} -> ${r.status} (${r.time}ms) ${r.ok ? "OK" : r.error || "FAIL"}`);
  }
  const okCount = results.filter(r => r.ok).length;
  console.log(`[KeepAlive] done: ${okCount}/${results.length} OK`);
});

// API: 手动触发 ping
export const pingAll = api(
  { expose: true, method: "GET", path: "/ping" },
  async (): Promise<{ results: PingResult[] }> => {
    const results: PingResult[] = [];
    for (const url of TARGETS) {
      const method = url.includes("reconnect") ? "POST" : "GET";
      results.push(await ping(url, method));
    }
    return { results };
  }
);

// 首页
export const index = api.raw(
  { expose: true, method: "GET", path: "/" },
  async (req, resp) => {
    resp.setHeader("Content-Type", "text/html");
    resp.end(`<!DOCTYPE html><html><head><title>Nezha Keepalive</title></head><body style="font-family:monospace;padding:40px"><h1>Nezha Keepalive</h1><p>Pings all probe endpoints every 5 minutes.</p><p><a href="/ping">Run ping now</a></p></body></html>`);
  }
);

export default crons;
