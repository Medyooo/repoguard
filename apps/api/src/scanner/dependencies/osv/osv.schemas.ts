import { z } from 'zod';

export const vulnIdSchema = z.string().regex(/^[A-Za-z0-9._:-]{1,100}$/);

/** Réponse de POST /v1/querybatch */
export const batchResponseSchema = z.object({
  results: z.array(
    z.object({
      vulns: z.array(z.object({ id: vulnIdSchema })).optional(),
      next_page_token: z.string().optional(),
    }),
  ),
});

/** Réponse de GET /v1/vulns/{id} (seulement les champs dont on se sert) */
export const vulnDetailSchema = z.object({
  id: vulnIdSchema,
  aliases: z.array(z.string()).optional(),
  summary: z.string().optional(),
  database_specific: z.unknown().optional(),
  affected: z
    .array(
      z.object({
        package: z
          .object({ name: z.string(), ecosystem: z.string() })
          .optional(),
        ranges: z
          .array(
            z.object({
              events: z
                .array(z.object({ fixed: z.string().optional() }))
                .optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
});

export type VulnDetail = z.infer<typeof vulnDetailSchema>;
