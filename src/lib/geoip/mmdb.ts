import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { isIPv4, isIPv6 } from "node:net";

/**
 * A small reader for MaxMind DB (.mmdb) files, the format DB-IP's free
 * IP-to-City and IP-to-ASN databases come in (spec:
 * https://maxmind.github.io/MaxMind-DB/). Lookups happen on this server:
 * no visitor IP is ever sent anywhere.
 *
 * The file is read in 4 KiB pages through a file descriptor with a bounded
 * page cache, so a 130 MB city database does not have to sit in memory.
 */

export type MmdbValue = string | number | bigint | boolean | Uint8Array | MmdbValue[] | { [key: string]: MmdbValue } | null;

export interface ByteSource {
  size: number;
  /** Reads len bytes at pos (fewer only at the end of the file). */
  read(pos: number, len: number): Uint8Array;
  close(): void;
}

const PAGE = 4096;
const MAX_PAGES = 2048; // 8 MiB of cache

export function fileSource(path: string): ByteSource {
  const fd = openSync(path, "r");
  const size = fstatSync(fd).size;
  const pages = new Map<number, Uint8Array>();
  const page = (index: number): Uint8Array => {
    let p = pages.get(index);
    if (p) {
      pages.delete(index);
      pages.set(index, p);
      return p;
    }
    const buf = Buffer.allocUnsafe(PAGE);
    const n = readSync(fd, buf, 0, PAGE, index * PAGE);
    p = buf.subarray(0, n);
    pages.set(index, p);
    if (pages.size > MAX_PAGES) pages.delete(pages.keys().next().value!);
    return p;
  };
  return {
    size,
    read(pos, len) {
      const end = Math.min(size, pos + len);
      const out = new Uint8Array(Math.max(0, end - pos));
      for (let at = pos; at < end; ) {
        const p = page(Math.floor(at / PAGE));
        const offset = at % PAGE;
        const take = Math.min(p.length - offset, end - at);
        if (take <= 0) break;
        out.set(p.subarray(offset, offset + take), at - pos);
        at += take;
      }
      return out;
    },
    close: () => closeSync(fd),
  };
}

export function bufferSource(bytes: Uint8Array): ByteSource {
  return { size: bytes.length, read: (pos, len) => bytes.subarray(pos, Math.min(bytes.length, pos + len)), close: () => undefined };
}

const MARKER = [0xab, 0xcd, 0xef, ...Array.from("MaxMind.com", (c) => c.charCodeAt(0))];
const DATA_SEPARATOR = 16;

class Decoder {
  constructor(
    private readonly src: ByteSource,
    /** File offset where pointers count from. */
    private readonly base: number,
  ) {}

  private bytes(pos: number, len: number): Uint8Array {
    const b = this.src.read(pos, len);
    if (b.length < len) throw new Error("mmdb: read past the end of the file");
    return b;
  }

  private uint(pos: number, len: number): bigint {
    let v = 0n;
    for (const byte of this.bytes(pos, len)) v = (v << 8n) | BigInt(byte);
    return v;
  }

  /** Decodes the value at pos; returns it and the position after it. */
  decode(pos: number, depth = 0): [MmdbValue, number] {
    if (depth > 32) throw new Error("mmdb: data nested too deep");
    const ctrl = this.bytes(pos++, 1)[0]!;
    let type = ctrl >> 5;
    if (type === 1) {
      const ss = (ctrl >> 3) & 3;
      const vvv = ctrl & 7;
      const b = this.bytes(pos, ss + 1);
      let target: number;
      if (ss === 0) target = (vvv << 8) | b[0]!;
      else if (ss === 1) target = ((vvv << 16) | (b[0]! << 8) | b[1]!) + 2048;
      else if (ss === 2) target = ((vvv << 24) | (b[0]! << 16) | (b[1]! << 8) | b[2]!) + 526336;
      else target = ((b[0]! << 24) >>> 0) + ((b[1]! << 16) | (b[2]! << 8) | b[3]!);
      const [value] = this.decode(this.base + target, depth + 1);
      return [value, pos + ss + 1];
    }
    if (type === 0) type = 7 + this.bytes(pos++, 1)[0]!;
    let size = ctrl & 0x1f;
    if (size === 29) size = 29 + this.bytes(pos++, 1)[0]!;
    else if (size === 30) {
      size = 285 + Number(this.uint(pos, 2));
      pos += 2;
    } else if (size === 31) {
      size = 65821 + Number(this.uint(pos, 3));
      pos += 3;
    }
    switch (type) {
      case 2:
        return [new TextDecoder().decode(this.bytes(pos, size)), pos + size];
      case 3:
        return [new DataView(this.bytes(pos, 8).slice().buffer).getFloat64(0), pos + 8];
      case 4:
        return [this.bytes(pos, size).slice(), pos + size];
      case 5:
      case 6:
        return [Number(this.uint(pos, size)), pos + size];
      case 8: {
        const v = Number(this.uint(pos, size));
        return [size === 4 ? v | 0 : v, pos + size];
      }
      case 9:
      case 10:
        return [this.uint(pos, size), pos + size];
      case 7: {
        const map: Record<string, MmdbValue> = {};
        for (let i = 0; i < size; i++) {
          const [key, afterKey] = this.decode(pos, depth + 1);
          const [value, afterValue] = this.decode(afterKey, depth + 1);
          map[String(key)] = value;
          pos = afterValue;
        }
        return [map, pos];
      }
      case 11: {
        const list: MmdbValue[] = [];
        for (let i = 0; i < size; i++) {
          const [value, after] = this.decode(pos, depth + 1);
          list.push(value);
          pos = after;
        }
        return [list, pos];
      }
      case 14:
        return [size !== 0, pos];
      case 15:
        return [new DataView(this.bytes(pos, 4).slice().buffer).getFloat32(0), pos + 4];
      default:
        throw new Error(`mmdb: unsupported data type ${type}`);
    }
  }
}

/** The 16 bytes of an IPv6 address, or the 4 of an IPv4 one; null when invalid. */
export function ipBytes(ip: string): Uint8Array | null {
  if (isIPv4(ip)) return Uint8Array.from(ip.split(".").map(Number));
  if (!isIPv6(ip)) return null;
  let text = ip.split("%")[0]!;
  const v4 = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const b = v4[1]!.split(".").map(Number);
    text = text.slice(0, -v4[1]!.length) + `${((b[0]! << 8) | b[1]!).toString(16)}:${((b[2]! << 8) | b[3]!).toString(16)}`;
  }
  const [head = "", tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  if (groups.length !== 8) return null;
  const out = new Uint8Array(16);
  groups.forEach((g, i) => {
    const v = parseInt(g, 16);
    out[i * 2] = v >> 8;
    out[i * 2 + 1] = v & 0xff;
  });
  return out;
}

export class MmdbReader {
  readonly metadata: Record<string, MmdbValue>;
  private readonly nodeCount: number;
  private readonly recordSize: number;
  private readonly ipVersion: number;
  private readonly treeSize: number;
  private readonly data: Decoder;
  private ipv4Start = 0;

  constructor(private readonly src: ByteSource) {
    const tailLen = Math.min(src.size, 128 * 1024);
    const tail = src.read(src.size - tailLen, tailLen);
    let at = -1;
    for (let i = tail.length - MARKER.length; i >= 0 && at < 0; i--) {
      if (MARKER.every((b, j) => tail[i + j] === b)) at = i + MARKER.length;
    }
    if (at < 0) throw new Error("mmdb: not a MaxMind DB file");
    const metaStart = src.size - tailLen + at;
    const [meta] = new Decoder(src, metaStart).decode(metaStart);
    if (!meta || typeof meta !== "object" || Array.isArray(meta) || meta instanceof Uint8Array) throw new Error("mmdb: bad metadata");
    this.metadata = meta as Record<string, MmdbValue>;
    this.nodeCount = Number(this.metadata.node_count);
    this.recordSize = Number(this.metadata.record_size);
    this.ipVersion = Number(this.metadata.ip_version);
    if (![24, 28, 32].includes(this.recordSize) || !(this.nodeCount > 0) || ![4, 6].includes(this.ipVersion)) throw new Error("mmdb: unsupported tree");
    this.treeSize = (this.recordSize * 2 * this.nodeCount) / 8;
    this.data = new Decoder(src, this.treeSize + DATA_SEPARATOR);
    if (this.ipVersion === 6) {
      let node = 0;
      for (let i = 0; i < 96 && node < this.nodeCount; i++) node = this.record(node, 0);
      this.ipv4Start = node;
    }
  }

  private record(node: number, bit: 0 | 1): number {
    const bytesPerNode = (this.recordSize * 2) / 8;
    const b = this.src.read(node * bytesPerNode, bytesPerNode);
    if (this.recordSize === 24) return bit === 0 ? (b[0]! << 16) | (b[1]! << 8) | b[2]! : (b[3]! << 16) | (b[4]! << 8) | b[5]!;
    if (this.recordSize === 28) {
      return bit === 0
        ? ((b[3]! & 0xf0) << 20) + ((b[0]! << 16) | (b[1]! << 8) | b[2]!)
        : ((b[3]! & 0x0f) << 24) + ((b[4]! << 16) | (b[5]! << 8) | b[6]!);
    }
    const o = bit === 0 ? 0 : 4;
    return ((b[o]! << 24) >>> 0) + ((b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!);
  }

  /** The record for an IP address, or null when the database has none. */
  get(ip: string): MmdbValue | null {
    const bytes = ipBytes(ip);
    if (!bytes) return null;
    if (bytes.length === 16 && this.ipVersion === 4) return null;
    let node = bytes.length === 4 && this.ipVersion === 6 ? this.ipv4Start : 0;
    const bits = bytes.length * 8;
    for (let i = 0; i < bits && node < this.nodeCount; i++) {
      node = this.record(node, ((bytes[i >> 3]! >> (7 - (i & 7))) & 1) as 0 | 1);
    }
    if (node <= this.nodeCount) return null;
    const pointer = node - this.nodeCount - DATA_SEPARATOR;
    return this.data.decode(this.treeSize + DATA_SEPARATOR + pointer)[0];
  }

  close(): void {
    this.src.close();
  }
}
