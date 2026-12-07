import "server-only";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { env } from "@/lib/env";
import { fileSource, MmdbReader, type MmdbValue } from "@/lib/geoip/mmdb";
import { logger } from "@/lib/logger";

/**
 * Approximate place and network of a visitor's IP, from DB-IP's free
 * "IP to City Lite" and "IP to ASN Lite" databases (CC BY 4.0,
 * https://db-ip.com/db/lite.php; the admin page credits DB-IP as the licence
 * asks). The databases are files on this server: a lookup never sends the IP
 * anywhere. Without the files every field is simply empty.
 */

export interface GeoInfo {
  country: string | null;
  region: string | null;
  city: string | null;
  isp: string | null;
}

const EMPTY: GeoInfo = { country: null, region: null, city: null, isp: null };
const FILES = { city: "dbip-city-lite.mmdb", asn: "dbip-asn-lite.mmdb" } as const;
type Kind = keyof typeof FILES;

const dir = () => resolve(env().GEOIP_DIR);

interface Opened {
  reader: MmdbReader | null;
  mtimeMs: number;
  checkedAt: number;
}
const shared = globalThis as typeof globalThis & { __clickspGeo?: Partial<Record<Kind, Opened>> };
const opened = (shared.__clickspGeo ??= {});

/** The open database, reopened when the monthly download replaced the file (checked once a minute). */
async function readerFor(kind: Kind): Promise<MmdbReader | null> {
  const now = Date.now();
  const current = opened[kind];
  if (current && now - current.checkedAt < 60_000) return current.reader;
  const path = join(dir(), FILES[kind]);
  const info = await stat(path).catch(() => null);
  if (current && info && info.mtimeMs === current.mtimeMs) {
    current.checkedAt = now;
    return current.reader;
  }
  current?.reader?.close();
  let reader: MmdbReader | null = null;
  if (info) {
    try {
      reader = new MmdbReader(fileSource(path));
    } catch (error) {
      logger.warn("geoip database unreadable", { kind, error: String(error) });
    }
  }
  opened[kind] = { reader, mtimeMs: info?.mtimeMs ?? 0, checkedAt: now };
  return reader;
}

const obj = (v: MmdbValue | undefined): Record<string, MmdbValue> | null => (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Uint8Array) ? (v as Record<string, MmdbValue>) : null);
const text = (v: MmdbValue | undefined, max: number) => (typeof v === "string" && v.trim() ? v.replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, max) : null);
const nameOf = (v: MmdbValue | undefined, max: number) => text(obj(obj(v)?.names)?.en, max);

/** Pure mapping of DB-IP records to the fields the visit log keeps. */
export function geoFromRecords(city: MmdbValue | null, asn: MmdbValue | null): GeoInfo {
  const c = obj(city);
  const iso = text(obj(c?.country)?.iso_code, 2)?.toUpperCase() ?? null;
  const subdivisions = c?.subdivisions;
  const subdivision = Array.isArray(subdivisions) ? subdivisions[0] : undefined;
  return {
    country: iso && /^[A-Z]{2}$/.test(iso) ? iso : null,
    region: nameOf(subdivision, 80),
    city: nameOf(c?.city, 80),
    isp: text(obj(asn)?.autonomous_system_organization, 120),
  };
}

export async function lookupGeo(ip: string | null): Promise<GeoInfo> {
  if (!ip) return EMPTY;
  try {
    const [city, asn] = await Promise.all([readerFor("city"), readerFor("asn")]);
    if (!city && !asn) return EMPTY;
    return geoFromRecords(city?.get(ip) ?? null, asn?.get(ip) ?? null);
  } catch (error) {
    logger.warn("geoip lookup failed", { error: String(error) });
    return EMPTY;
  }
}

const MONTH_MS = 31 * 86_400_000;

/**
 * Monthly job: downloads this month's DB-IP Lite files when ours are missing
 * or older than a month. Only the public file is fetched (no visitor data is
 * sent). Unreachable or broken downloads leave the old files in place.
 */
export async function updateGeoDatabases(now = new Date()): Promise<Record<Kind, string>> {
  const result: Record<Kind, string> = { city: "skipped", asn: "skipped" };
  if (!env().GEOIP_DOWNLOAD) return result;
  await mkdir(dir(), { recursive: true });
  const month = now.toISOString().slice(0, 7);
  for (const kind of Object.keys(FILES) as Kind[]) {
    const target = join(dir(), FILES[kind]);
    const info = await stat(target).catch(() => null);
    if (info && now.getTime() - info.mtimeMs < MONTH_MS) {
      result[kind] = "current";
      continue;
    }
    const url = `https://download.db-ip.com/free/dbip-${kind}-lite-${month}.mmdb.gz`;
    const temp = `${target}.download`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10 * 60_000) });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      await pipeline(Readable.fromWeb(res.body as never), createGunzip(), createWriteStream(temp));
      new MmdbReader(fileSource(temp)).close(); // refuse a file that does not open
      await rename(temp, target);
      result[kind] = "updated";
    } catch (error) {
      await rm(temp, { force: true });
      logger.warn("geoip download failed", { kind, url, error: String(error) });
      result[kind] = "failed";
    }
  }
  return result;
}
