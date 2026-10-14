import { z } from "zod";
export const FeedbackSchema = z.object({
  projectId: z.string().uuid(), runId: z.string().uuid(),
  kind: z.enum(["helpful", "not_helpful", "experiment_proposed", "experiment_outcome"]),
  consent: z.literal(true),
  data: z.object({
    recommendationId: z.string().max(80).optional(), note: z.string().max(1000).optional(),
    hypothesis: z.string().min(10).max(1000).optional(), baselineRunId: z.string().uuid().optional(),
    postRunId: z.string().uuid().optional(), rollback: z.string().max(1000).optional(),
    humanApproved: z.boolean().optional(), outcome: z.enum(["improved", "unchanged", "worse", "inconclusive"]).optional(),
  }),
}).superRefine((f, ctx) => {
  if (f.kind === "experiment_proposed" && (!f.data.hypothesis || !f.data.baselineRunId || !f.data.rollback)) ctx.addIssue({ code: "custom", message: "Experiment needs hypothesis, baseline and rollback plan" });
  if (f.kind === "experiment_outcome" && (!f.data.postRunId || !f.data.outcome || f.data.humanApproved !== true)) ctx.addIssue({ code: "custom", message: "Outcome needs post-run evidence and human-approved change" });
});
