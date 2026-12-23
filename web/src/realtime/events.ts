import { z } from 'zod';

const count = z.number().int().optional();

export const fillupChangedSchema = z.object({
  action: z.enum(['created', 'updated', 'deleted', 'imported', 'stations']),
  at: z.string(),
  fillupId: z.number().int().optional(),
  type: z.literal('fillup.changed'),
  vehicleIds: z.array(z.number().int()),
});

export const importStages = ['received', 'validated', 'saved', 'finished', 'failed'] as const;

export const importProgressSchema = z.object({
  at: z.string(),
  duplicates: count,
  importId: z.string(),
  inserted: count,
  rejected: count,
  rows: count,
  stage: z.enum(importStages),
  stationsCreated: count,
  type: z.literal('import.progress'),
  valid: count,
  vehiclesCreated: count,
});

export const realtimeEventSchema = z.discriminatedUnion('type', [fillupChangedSchema, importProgressSchema]);

export type FillupChanged = z.infer<typeof fillupChangedSchema>;
export type ImportProgress = z.infer<typeof importProgressSchema>;
export type ImportStage = ImportProgress['stage'];
export type RealtimeEvent = z.infer<typeof realtimeEventSchema>;
