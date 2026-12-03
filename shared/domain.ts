import { z } from "zod";
export interface Visit {
  id: string;
  alias: string;
  visit_kind: string;
  required_role: string;
  duration_min: number;
  preferred_from: string;
  preferred_to: string;
  forms_complete: boolean;
  insurance_verified: boolean;
  contact_confirmed: boolean;
  version: number;
  appointment_id: string | null;
}
export interface Slot {
  id: string;
  starts_at: string;
  duration_min: number;
  provider_role: string;
  chair: string;
  booked_visit_id: string | null;
}
export interface Hold {
  slot_id: string;
  visit_id: string;
  expires_at: string;
}
export interface Task {
  code: string;
  title: string;
  visit_id?: string;
}
export interface Draft {
  visit_id: string;
  version: number;
  body: Task[];
  approved: boolean;
}
export interface Audit {
  visit_id: string;
  action: string;
  created_at: string;
}
export interface Snapshot {
  visits: Visit[];
  slots: Slot[];
  holds: Hold[];
  drafts: Draft[];
  tasks: Task[];
  audit: Audit[];
  role: "staff" | "patient";
  mode: string;
}
export const taskSchema = z
  .object({
    code: z.enum(["forms", "insurance", "contact"]),
    title: z.string().min(1).max(160),
  })
  .strict();
export const draftSchema = z.array(taskSchema).max(3);
export const actionSchema = z
  .object({
    action: z.enum([
      "forms",
      "contact",
      "insurance",
      "hold",
      "release",
      "confirm",
      "approve_draft",
    ]),
    version: z.number().int().positive(),
    slot: z.string().uuid().nullable().default(null),
    key: z.string().uuid(),
  })
  .strict();
export function findings(v: Visit): Task[] {
  return [
    !v.forms_complete && {
      code: "forms",
      title: "Ask the patient to complete the intake form",
    },
    !v.insurance_verified && {
      code: "insurance",
      title: "Have staff review the insurance information",
    },
    !v.contact_confirmed && {
      code: "contact",
      title: "Confirm the preferred contact details",
    },
  ].filter(Boolean) as Task[];
}
export function eligible(v: Visit, s: Slot, holds: Hold[], now = Date.now()) {
  return (
    !v.appointment_id &&
    !s.booked_visit_id &&
    s.provider_role === v.required_role &&
    s.duration_min >= v.duration_min &&
    Date.parse(s.starts_at) >= Date.parse(v.preferred_from) &&
    Date.parse(s.starts_at) <= Date.parse(v.preferred_to) &&
    !holds.some(
      (h) =>
        h.slot_id === s.id &&
        h.visit_id !== v.id &&
        Date.parse(h.expires_at) > now,
    )
  );
}
