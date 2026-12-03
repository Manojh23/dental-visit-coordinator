import { z } from "zod";
import { findings } from "../../../../shared/domain";
import { repository } from "../../../utils/repository";
import { generateDraft } from "../../../utils/task-draft";
export default defineEventHandler(async (event) => {
  const body = z
    .object({ version: z.number().int().positive(), key: z.string().uuid() })
    .strict()
    .safeParse(await readBody(event));
  if (!body.success)
    throw createError({
      statusCode: 422,
      statusMessage: "Invalid draft request",
    });
  const repo = repository(event);
  const snapshot = await repo.snapshot();
  if (snapshot.role !== "staff")
    throw createError({
      statusCode: 403,
      statusMessage: "Staff permission required",
    });
  const id = getRouterParam(event, "id");
  const visit = snapshot.visits.find((v) => v.id === id);
  if (!visit)
    throw createError({ statusCode: 404, statusMessage: "Visit not found" });
  if (visit.version !== body.data.version)
    throw createError({
      statusCode: 409,
      statusMessage: "Refresh the changed visit",
    });
  const config = useRuntimeConfig(event);
  const result = await generateDraft(
    findings(visit),
    config.geminiApiKey,
    config.geminiModel,
  );
  try {
    await repo.action({
      p_visit: id,
      p_action: "save_draft",
      p_version: body.data.version,
      p_slot: null,
      p_key: body.data.key,
      p_draft: result.tasks,
    });
  } catch {
    throw createError({
      statusCode: 409,
      statusMessage: "Visit changed while drafting; refresh",
    });
  }
  return result;
});
