"use node";

import { api } from "encore.dev/api";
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

function ping(url: string): Promise<PingResult> {
  return new Promise((resolve) => {
    const start = Date.now();
    const mod = url.startsWith("https") ? https : http;
    const req = mod.request(url, { method: "GET", timeout: 15000, rejectUnauthorized: false } as any, (res) => {
      res.resume();
      resolve({ url, status: res.statusCode || 0, time: Date.now() - start, ok: (res.statusCode || 0) < 500 });
    });
    req.on("error", (e) => resolve({ url, status: 0, time: Date.now() - start, ok: false, error: e.message }));
    req.on("timeout", () => { req.destroy(); resolve({ url, status: 0, time: Date.now() - start, ok: false, error: "timeout" }); });
    req.end();
  });
}

// 每 5 分钟 ping 所有探针（用 setInterval 代替 Encore cron）
async function pingAllTargets() {
  for (const url of TARGETS) {
    const r = await ping(url);
    console.log(`[KeepAlive] ${url} -> ${r.status} (${r.time}ms) ${r.ok ? "OK" : r.error || "FAIL"}`);
  }
}

// 启动时 ping 一次
pingAllTargets();

// 每 5 分钟 ping
setInterval(pingAllTargets, 5 * 60 * 1000);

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
