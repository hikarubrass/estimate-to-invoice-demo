import { expect } from 'vitest';
import { newJobInput, type JobInput } from '../src/domain/jobs';
import { createSampleData } from '../src/domain/sample';
import type { AppData, Job, Result } from '../src/domain/types';

export const TODAY = '2027-01-15';

export function sampleData(today = TODAY): AppData {
  return createSampleData(today);
}

export function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

export function messagesOf(result: Result<unknown>): string[] {
  return result.ok ? [] : result.errors.map((error) => error.message);
}

export function jobOf(data: AppData, jobId: string): Job {
  const job = data.jobs.find((other) => other.id === jobId);
  expect(job).toBeDefined();
  return job!;
}

export function jobInput(changes: Partial<JobInput> = {}): JobInput {
  return { ...newJobInput(), customerId: 'c1', ...changes };
}

/** 保存済みの案件を、そのまま入力の形に戻す。 */
export function inputOf(job: Job): JobInput {
  return {
    customerId: job.customerId,
    title: job.title,
    note: job.note,
    lines: job.lines.map((line) => ({
      name: line.name,
      quantity: String(line.quantity),
      unitPrice: String(line.unitPrice),
    })),
  };
}
