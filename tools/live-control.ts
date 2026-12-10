// How `npm run live -- <command>` talks to the live service (scripts/live-service.mjs,
// Module 13). Plain files in DATA_DIR\service, so it works the same on every system
// and needs no open port:
//   request.txt   one word, written by `npm run live`: stop, start or restart
//   status.json   written by the service: state, server process id, since when
//   service.lock  the service's own process id (only one service at a time)
//   start-log.txt one line each time the service or the server starts or stops
//   logs\server-YYYY-MM-DD.txt   what the server prints (kept 30 days)
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type ServiceState = 'starting' | 'running' | 'stopping' | 'stopped' | 'waiting-to-retry';
export type Request = 'stop' | 'start' | 'restart';
export const REQUESTS: readonly Request[] = ['stop', 'start', 'restart'];

export interface ServiceStatus {
  state: ServiceState;
  /** The server's process id while it runs. */
  pid?: number;
  /** The service's own process id. */
  servicePid: number;
  since: string;
  /** Why it is in this state, in plain words. */
  note?: string;
}

/**
 * Adds text to a log file, or writes a whole file, and never throws: false if it
 * failed. The service keeps the site running, so a full disk or a file Windows has
 * briefly locked must cost a log line, not stop the site (pre-launch audit,
 * 2026-12-10: before, any such error ended the service and the site with it).
 */
export function appendSafely(file: string, text: string | Uint8Array): boolean {
  try {
    appendFileSync(file, text);
    return true;
  } catch {
    return false;
  }
}
export function writeSafely(file: string, text: string): boolean {
  try {
    writeFileSync(file, text);
    return true;
  } catch {
    return false;
  }
}

/** Server log files older than this are deleted by the service. */
export const LOG_KEEP_DAYS = 30;

export function servicePaths(dataDir: string) {
  const dir = path.join(dataDir, 'service');
  return {
    dir,
    request: path.join(dir, 'request.txt'),
    status: path.join(dir, 'status.json'),
    lock: path.join(dir, 'service.lock'),
    startLog: path.join(dir, 'start-log.txt'),
    logs: path.join(dir, 'logs'),
  };
}

export function readStatus(dataDir: string): ServiceStatus | undefined {
  try {
    return JSON.parse(readFileSync(servicePaths(dataDir).status, 'utf8')) as ServiceStatus;
  } catch {
    return undefined;
  }
}

/** True if a process with this id exists (signal 0 only checks; it stops nothing). */
export function isAlive(pid: number | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** When the computer last started, in milliseconds (the same on every system). */
export function bootTime(): number {
  return Date.now() - os.uptime() * 1000;
}

/**
 * The running service's process id, or undefined if no service is running.
 * A lock written before the computer last started is old, whatever its number:
 * after a power cut the system may give that number to another program, and the
 * new service would then wrongly think one is running and never start the site
 * (pre-launch audit, 2026-12-10). Two seconds' leeway for the rounding of uptime.
 */
export function runningService(dataDir: string, startedAt = bootTime()): number | undefined {
  const lock = servicePaths(dataDir).lock;
  if (!existsSync(lock)) return undefined;
  if (statSync(lock).mtimeMs + 2000 < startedAt) return undefined;
  const pid = Number(readFileSync(lock, 'utf8').trim());
  return isAlive(pid) ? pid : undefined;
}

export function writeRequest(dataDir: string, request: Request): void {
  const paths = servicePaths(dataDir);
  mkdirSync(paths.dir, { recursive: true });
  writeFileSync(paths.request, request);
}
