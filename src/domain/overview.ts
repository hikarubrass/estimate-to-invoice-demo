import { daysBetween } from './date';
import { totalsOf } from './money';
import { jobsOn, type ScheduledJob } from './schedule';
import { STATUSES, statusOf, type JobStatus } from './status';
import { normalizeForSearch } from './text';
import type { AppData, IsoDate, Job } from './types';

export interface JobGroup {
  jobs: Job[];
  /** 税込の合計 */
  total: number;
}

export interface Overview {
  todaysWork: ScheduledJob[];
  awaitingReply: JobGroup;
  notInvoiced: JobGroup;
  awaitingPayment: JobGroup;
}

function groupOf(
  data: AppData,
  belongs: (job: Job) => boolean,
  dateOf: (job: Job) => IsoDate,
): JobGroup {
  const jobs = data.jobs
    .filter(belongs)
    .sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || a.no.localeCompare(b.no));
  return { jobs, total: jobs.reduce((sum, job) => sum + totalsOf(job).total, 0) };
}

/** ホームの4つの枠 */
export function overviewOf(data: AppData, today: IsoDate): Overview {
  return {
    todaysWork: jobsOn(data, today).filter((job) =>
      ['ordered', 'done'].includes(statusOf(job)),
    ),
    awaitingReply: groupOf(
      data,
      (job) => statusOf(job) === 'estimating' && job.sentOn !== null,
      (job) => job.sentOn ?? '',
    ),
    notInvoiced: groupOf(
      data,
      (job) => statusOf(job) === 'done',
      (job) => job.completion?.on ?? '',
    ),
    awaitingPayment: groupOf(
      data,
      (job) => statusOf(job) === 'invoiced',
      (job) => job.invoice?.dueOn ?? '',
    ),
  };
}

/** 期限を過ぎた日数の言葉。期限の当日までと、入金済みは null。 */
export function overdueText(job: Job, today: IsoDate): string | null {
  if (!job.invoice || job.paidOn) return null;
  const days = daysBetween(job.invoice.dueOn, today);
  return days > 0 ? `期限を${days}日過ぎています` : null;
}

export function searchJobs(data: AppData, query: string, status: JobStatus | null): Job[] {
  const target = normalizeForSearch(query);
  const customerNames = new Map(data.customers.map(({ id, name }) => [id, name]));
  return data.jobs
    .filter((job) => status === null || statusOf(job) === status)
    .filter((job) =>
      [job.no, job.title, customerNames.get(job.customerId) ?? ''].some((text) =>
        normalizeForSearch(text).includes(target),
      ),
    )
    .reverse();
}

export function countByStatus(jobs: readonly Job[]): Record<JobStatus, number> {
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Record<
    JobStatus,
    number
  >;
  for (const job of jobs) counts[statusOf(job)] += 1;
  return counts;
}
