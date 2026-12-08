import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { requirePermission } from "@/lib/server/rbac";
import {
  DEFAULT_LABEL_SETTINGS,
  normalizeLabelSettings,
  type LabelSettings,
} from "@/lib/shipping/label-templates";

export const getLabelSettings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async (): Promise<LabelSettings> => {
    try {
      const sql = await getSql();
      const rows = await sql`
        select label_template, label_footer, label_show_logo, label_show_from, label_show_maxicode
        from platform_settings where id = 1
      `;
      const row = rows[0];
      if (!row) return DEFAULT_LABEL_SETTINGS;
      return normalizeLabelSettings({
        template: String(row.label_template ?? "") as LabelSettings["template"],
        footer: String(row.label_footer ?? ""),
        showLogo: row.label_show_logo !== false,
        showFrom: row.label_show_from !== false,
        showMaxicode: row.label_show_maxicode !== false,
      });
    } catch {
      return DEFAULT_LABEL_SETTINGS;
    }
  });

export const saveLabelSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: LabelSettings) => normalizeLabelSettings(data))
  .handler(async ({ context, data }): Promise<LabelSettings> => {
    await requirePermission(context.userId, "templates");
    const sql = await getSql();
    await sql`
      update platform_settings
      set label_template = ${data.template},
          label_footer = ${data.footer},
          label_show_logo = ${data.showLogo},
          label_show_from = ${data.showFrom},
          label_show_maxicode = ${data.showMaxicode}
      where id = 1
    `;
    return data;
  });
