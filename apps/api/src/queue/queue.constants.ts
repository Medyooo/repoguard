import { z } from 'zod';

export const SCAN_QUEUE = 'scans';
export const SCAN_JOB = 'scan';

export const scanJobSchema = z.object({ scanId: z.string().uuid() });
export type ScanJobData = z.infer<typeof scanJobSchema>;
