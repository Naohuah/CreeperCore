import { useSyncExternalStore } from "react";

export interface DayPlay {
  seconds: number;
  launches: number;
}

export interface InstanceHistory {
  versionId: string;
  lastPlayedAt: number | null;
  launches: number;
  playSeconds: number;
  days: Record<string, DayPlay>;
}

type HistoryMap = Record<string, InstanceHistory>;

const HISTORY_KEY = "creeper-history-v1";
const MAX_DAYS = 90;
const EVENT = "creeper-local-data-changed";

function dayKey(time = Date.now()): string {
  const date = new Date(time);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The session still keeps the in-memory copy.
  }
}

function normalizeHistory(input: HistoryMap): HistoryMap {
  const output: HistoryMap = {};
  for (const [id, value] of Object.entries(input)) {
    if (!value || typeof value !== "object") continue;
    output[id] = {
      versionId: id,
      lastPlayedAt: typeof value.lastPlayedAt === "number" ? value.lastPlayedAt : null,
      launches: typeof value.launches === "number" ? value.launches : 0,
      playSeconds: typeof value.playSeconds === "number" ? value.playSeconds : 0,
      days: value.days && typeof value.days === "object" ? value.days : {},
    };
  }
  return output;
}

let cache: HistoryMap | null = null;
let snapshot = { history: {} as HistoryMap };

function rebuildSnapshot(): void {
  snapshot = { history: cache ?? readHistory() };
}

function notify(): void {
  rebuildSnapshot();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(EVENT));
  }
}

function readHistory(): HistoryMap {
  if (cache) return cache;
  cache = normalizeHistory(readJson<HistoryMap>(HISTORY_KEY, {}));
  return cache;
}

export function historyFor(versionId: string | null | undefined): InstanceHistory | null {
  if (!versionId) return null;
  return readHistory()[versionId] ?? null;
}

export function lastPlayedAt(versionId: string): number | null {
  return historyFor(versionId)?.lastPlayedAt ?? null;
}

export function recordLaunch(versionId: string, at = Date.now()): void {
  const history = readHistory();
  const entry = history[versionId] ?? {
    versionId,
    lastPlayedAt: null,
    launches: 0,
    playSeconds: 0,
    days: {},
  };
  const key = dayKey(at);
  const day = entry.days[key] ?? { seconds: 0, launches: 0 };
  entry.lastPlayedAt = at;
  entry.launches += 1;
  entry.days = {
    ...entry.days,
    [key]: { seconds: day.seconds, launches: day.launches + 1 },
  };
  trimDays(entry);
  history[versionId] = entry;
  writeJson(HISTORY_KEY, history);
  notify();
}

export function recordSession(versionId: string, seconds: number, endedAt = Date.now()): void {
  const play = Math.max(0, Math.round(seconds));
  if (play <= 0) return;
  const history = readHistory();
  const entry = history[versionId] ?? {
    versionId,
    lastPlayedAt: endedAt,
    launches: 1,
    playSeconds: 0,
    days: {},
  };
  const key = dayKey(endedAt);
  const day = entry.days[key] ?? { seconds: 0, launches: 1 };
  entry.playSeconds += play;
  entry.lastPlayedAt = Math.max(entry.lastPlayedAt ?? 0, endedAt);
  entry.days = { ...entry.days, [key]: { seconds: day.seconds + play, launches: day.launches } };
  trimDays(entry);
  history[versionId] = entry;
  writeJson(HISTORY_KEY, history);
  notify();
}

function trimDays(entry: InstanceHistory): void {
  const keys = Object.keys(entry.days).sort();
  if (keys.length <= MAX_DAYS) return;
  const remove = keys.slice(0, keys.length - MAX_DAYS);
  for (const key of remove) delete entry.days[key];
}

if (typeof window !== "undefined") rebuildSnapshot();

function subscribe(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

function getSnapshot() {
  return snapshot;
}

export function useLocalData() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}