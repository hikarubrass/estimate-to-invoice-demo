import { staffName } from './constants';
import { formatTimeRange } from './date';
import type { AppData, Job, Schedule } from './types';

export type ScheduledJob = Job & { schedule: Schedule };

function isScheduled(job: Job): job is ScheduledJob {
  return job.schedule !== null;
}

/** 予定のある案件を、時刻の早い順に並べる。 */
export function jobsOn(data: AppData, date: string): ScheduledJob[] {
  return data.jobs
    .filter(isScheduled)
    .filter((job) => job.schedule.date === date)
    .sort((a, b) => a.schedule.start.localeCompare(b.schedule.start) || a.no.localeCompare(b.no));
}

/** 同じ人の時間が重なる予定。終わりと始まりが同じ時刻なら、重なりに数えない。 */
export function findOverlaps(data: AppData, jobId: string, schedule: Schedule): ScheduledJob[] {
  return jobsOn(data, schedule.date).filter(
    (job) =>
      job.id !== jobId &&
      job.schedule.staffId === schedule.staffId &&
      schedule.start < job.schedule.end &&
      job.schedule.start < schedule.end,
  );
}

export function overlapMessage(job: ScheduledJob): string {
  const { staffId, start, end } = job.schedule;
  return `${staffName(staffId)}さんは、この日の ${formatTimeRange(start, end)} に『${job.title}』の予定があります`;
}
