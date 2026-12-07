import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Unknown notification.");

export const markNotificationsReadSchema = z.object({
  ids: z.array(objectId).min(1).max(50),
});

export const notificationFilterSchema = z.enum(["all", "unread"]).catch("all");

export const notificationPageSchema = z.coerce.number().int().min(1).max(500).catch(1);
