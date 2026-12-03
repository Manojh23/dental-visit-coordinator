import { actionSchema } from "../../../../shared/domain";
import { repository } from "../../../utils/repository";
export default defineEventHandler(async (event) => {
  const parsed = actionSchema.safeParse(await readBody(event));
  if (!parsed.success)
    throw createError({
      statusCode: 422,
      statusMessage: "Invalid action payload",
    });
  const id = getRouterParam(event, "id");
  const b = parsed.data;
  try {
    return await repository(event).action({
      p_visit: id,
      p_action: b.action,
      p_version: b.version,
      p_slot: b.slot,
      p_key: b.key,
    });
  } catch (error: any) {
    throw createError({
      statusCode: 409,
      statusMessage: error.statusMessage || error.message || "Action failed",
    });
  }
});
