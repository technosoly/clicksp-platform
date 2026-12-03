/** Database access for the admin customer list (users holding the customer role). */
import type { DbClient } from "@/lib/db";

export interface CustomerRow {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  phoneNumber: string | null;
  status: string;
  createdAt: Date;
  lastLoginAt: Date | null;
}

const PAGE = 50;

/** Newest first; `search` matches the phone digits or the name. One extra row tells whether there is a next page. */
export async function listCustomers(client: DbClient, input: { phoneDigits: string | null; name: string | null; page: number }): Promise<{ rows: CustomerRow[]; hasMore: boolean; total: number }> {
  const or = [
    ...(input.phoneDigits ? [{ phoneNumber: { contains: input.phoneDigits } }] : []),
    ...(input.name
      ? [
          { name: { contains: input.name, mode: "insensitive" as const } },
          { profile: { is: { firstName: { contains: input.name, mode: "insensitive" as const } } } },
          { profile: { is: { lastName: { contains: input.name, mode: "insensitive" as const } } } },
        ]
      : []),
  ];
  const where = {
    userRoles: { some: { role: { key: "customer" } } },
    ...(or.length ? { OR: or } : {}),
  };
  const [rows, total] = await Promise.all([
    client.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * PAGE,
      take: PAGE + 1,
      select: { id: true, name: true, phoneNumber: true, status: true, createdAt: true, lastLoginAt: true, profile: { select: { firstName: true, lastName: true } } },
    }),
    client.user.count({ where }),
  ]);
  return {
    rows: rows.slice(0, PAGE).map((r) => ({
      id: r.id,
      name: r.name,
      firstName: r.profile?.firstName ?? null,
      lastName: r.profile?.lastName ?? null,
      phoneNumber: r.phoneNumber,
      status: r.status,
      createdAt: r.createdAt,
      lastLoginAt: r.lastLoginAt,
    })),
    hasMore: rows.length > PAGE,
    total,
  };
}
