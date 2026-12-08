import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { mapAddress } from "./map";
import type { AddressInput, AddressKind, SavedAddress } from "@/lib/shipping/types";

export const listAddresses = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<SavedAddress[]> => {
    const sql = await getSql();
    const rows = await sql`select * from addresses where user_id = ${context.userId} order by created_at desc`;
    return rows.map(mapAddress);
  });

export const saveAddress = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (data: {
      id?: number;
      label?: string | null;
      kind?: AddressKind;
      address: AddressInput;
    }) => data,
  )
  .handler(async ({ context, data }): Promise<SavedAddress> => {
    const sql = await getSql();
    const a = data.address;
    const kind = data.kind ?? "both";
    if (data.id) {
      const rows = await sql`
        update addresses set
          label = ${data.label ?? null},
          kind = ${kind},
          name = ${a.name},
          company = ${a.company ?? null},
          street1 = ${a.street1},
          street2 = ${a.street2 ?? null},
          city = ${a.city},
          state = ${a.state.toUpperCase()},
          postal_code = ${a.postalCode},
          country = ${a.country ?? "US"},
          phone = ${a.phone ?? null},
          is_residential = ${a.isResidential ?? false}
        where id = ${data.id} and user_id = ${context.userId}
        returning *
      `;
      if (!rows[0]) throw new Error("Address not found");
      return mapAddress(rows[0]);
    }
    const rows = await sql`
      insert into addresses (
        user_id, label, kind, name, company, street1, street2, city, state,
        postal_code, country, phone, is_residential
      ) values (
        ${context.userId}, ${data.label ?? null}, ${kind}, ${a.name}, ${a.company ?? null},
        ${a.street1}, ${a.street2 ?? null}, ${a.city}, ${a.state.toUpperCase()},
        ${a.postalCode}, ${a.country ?? "US"}, ${a.phone ?? null}, ${a.isResidential ?? false}
      ) returning *
    `;
    return mapAddress(rows[0]!);
  });

export const deleteAddress = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: number) => id)
  .handler(async ({ context, data: id }) => {
    const sql = await getSql();
    await sql`delete from addresses where id = ${id} and user_id = ${context.userId}`;
    return { ok: true };
  });

export const importAddresses = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (
      rows: {
        label: string;
        kind: AddressKind;
        address: AddressInput;
      }[],
    ) => rows.slice(0, 200),
  )
  .handler(async ({ context, data: rows }): Promise<{ imported: number }> => {
    const sql = await getSql();
    let imported = 0;
    for (const row of rows) {
      const a = row.address;
      await sql`
        insert into addresses (
          user_id, label, kind, name, company, street1, street2, city, state,
          postal_code, country, phone, is_residential
        ) values (
          ${context.userId}, ${row.label || a.name}, ${row.kind}, ${a.name}, ${a.company ?? null},
          ${a.street1}, ${a.street2 ?? null}, ${a.city}, ${a.state.toUpperCase()},
          ${a.postalCode}, ${a.country ?? "US"}, ${a.phone ?? null}, ${a.isResidential ?? false}
        )
      `;
      imported += 1;
    }
    return { imported };
  });
