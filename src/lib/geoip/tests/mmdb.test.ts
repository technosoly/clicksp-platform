import { describe, expect, it } from "vitest";
import { bufferSource, ipBytes, MmdbReader } from "../mmdb";

/** A tiny MaxMind DB writer (24-bit records, maps of strings) for tests. */
function encodeValue(value: unknown): number[] {
  const header = (type: number, size: number) => (type <= 7 ? [(type << 5) | size] : [size, type - 7]);
  if (typeof value === "string") {
    const bytes = [...new TextEncoder().encode(value)];
    if (bytes.length >= 29) throw new Error("test writer: short strings only");
    return [...header(2, bytes.length), ...bytes];
  }
  if (Array.isArray(value)) return [...header(11, value.length), ...value.flatMap(encodeValue)];
  if (typeof value === "number") {
    const bytes = [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
    return [...header(6, 4), ...bytes];
  }
  const entries = Object.entries(value as Record<string, unknown>);
  return [...header(7, entries.length), ...entries.flatMap(([k, v]) => [...encodeValue(k), ...encodeValue(v)])];
}

function buildDb(ipVersion: 4 | 6, networks: { bits: number[]; data: unknown }[]): Uint8Array {
  const nodes: [number, number][] = [[-1, -1]];
  const data: number[] = [];
  const leaves: { node: number; side: 0 | 1; offset: number }[] = [];
  for (const net of networks) {
    const offset = data.length;
    data.push(...encodeValue(net.data));
    let node = 0;
    net.bits.forEach((bit, i) => {
      const side = bit as 0 | 1;
      if (i === net.bits.length - 1) leaves.push({ node, side, offset });
      else {
        if (nodes[node]![side] < 0) {
          nodes.push([-1, -1]);
          nodes[node]![side] = nodes.length - 1;
        }
        node = nodes[node]![side];
      }
    });
  }
  const count = nodes.length;
  for (const n of nodes) for (const side of [0, 1] as const) if (n[side] < 0) n[side] = count; // empty
  for (const leaf of leaves) nodes[leaf.node]![leaf.side] = count + 16 + leaf.offset;
  const tree = nodes.flatMap(([l, r]) => [(l >> 16) & 255, (l >> 8) & 255, l & 255, (r >> 16) & 255, (r >> 8) & 255, r & 255]);
  const meta = encodeValue({ node_count: count, record_size: 24, ip_version: ipVersion, database_type: "test" });
  return Uint8Array.from([...tree, ...Array(16).fill(0), ...data, 0xab, 0xcd, 0xef, ...new TextEncoder().encode("MaxMind.com"), ...meta]);
}

const bitsOf = (ip: string, prefix: number) => {
  const bytes = ipBytes(ip)!;
  return Array.from({ length: prefix }, (_, i) => (bytes[i >> 3]! >> (7 - (i & 7))) & 1);
};

describe("MmdbReader", () => {
  it("finds the record of an IPv4 network and nothing elsewhere", () => {
    const reader = new MmdbReader(
      bufferSource(buildDb(4, [{ bits: bitsOf("5.119.0.0", 16), data: { country: { iso_code: "IR" }, city: { names: { en: "Tehran" } }, subdivisions: [{ names: { en: "Tehran" } }] } }])),
    );
    expect(reader.get("5.119.36.162")).toEqual({ country: { iso_code: "IR" }, city: { names: { en: "Tehran" } }, subdivisions: [{ names: { en: "Tehran" } }] });
    expect(reader.get("8.8.8.8")).toBeNull();
    expect(reader.get("not an ip")).toBeNull();
  });

  it("looks IPv4 addresses up under ::/96 in an IPv6 database", () => {
    const reader = new MmdbReader(
      bufferSource(buildDb(6, [
        { bits: [...Array(96).fill(0), ...bitsOf("85.185.0.0", 16)], data: { autonomous_system_organization: "TCI" } },
        { bits: bitsOf("2a01:5ec0::", 32), data: { autonomous_system_organization: "Irancell" } },
      ])),
    );
    expect(reader.get("85.185.33.231")).toEqual({ autonomous_system_organization: "TCI" });
    expect(reader.get("2a01:5ec0:1::5")).toEqual({ autonomous_system_organization: "Irancell" });
    expect(reader.get("1.1.1.1")).toBeNull();
  });

  it("refuses a file that is not a MaxMind DB", () => {
    expect(() => new MmdbReader(bufferSource(new Uint8Array(100)))).toThrow(/not a MaxMind DB/);
  });
});
