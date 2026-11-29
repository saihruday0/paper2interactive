import type { SimulationParameter } from "@/types/paper";

export function decimalsOf(n: number): number {
  const s = String(n);
  if (s.includes("e-")) return parseInt(s.split("e-")[1] ?? "0", 10);
  const i = s.indexOf(".");
  return i < 0 ? 0 : s.length - i - 1;
}

export function formatParam(p: SimulationParameter, v: number): string {
  const d = Math.min(6, Math.max(decimalsOf(p.step), decimalsOf(p.min)));
  return v.toFixed(d);
}

export function formatNum(v: number): string {
  if (!Number.isFinite(v)) return "∞";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e4 || a < 1e-2) return v.toExponential(2);
  return v.toFixed(a >= 100 ? 1 : 3);
}

export function formatTick(v: number): string {
  if (!Number.isFinite(v)) return "";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e4 || a < 1e-2) return v.toExponential(0);
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

export function clampToParam(p: SimulationParameter, v: number): number {
  const lo = Math.min(p.min, p.max);
  const hi = Math.max(p.min, p.max);
  return Math.max(lo, Math.min(hi, v));
}
