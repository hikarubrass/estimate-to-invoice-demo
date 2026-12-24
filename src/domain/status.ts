import type { Job } from './types';

export const STATUSES = ['estimating', 'ordered', 'done', 'invoiced', 'paid'] as const;
export type JobStatus = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<JobStatus, string> = {
  estimating: '見積中',
  ordered: '受注',
  done: '作業済み',
  invoiced: '請求済み',
  paid: '入金済み',
};

/** 状態は保存せず、記録した日付から決める。日付と状態が食い違うことがなくなる。 */
export function statusOf(job: Job): JobStatus {
  if (job.paidOn) return 'paid';
  if (job.invoice) return 'invoiced';
  if (job.completion) return 'done';
  if (job.orderedOn) return 'ordered';
  return 'estimating';
}

export type NextAction = 'markSent' | 'order' | 'schedule' | 'complete' | 'invoice' | 'pay';

/** 案件の詳細で「次にすること」として1つだけ勧める操作。入金済みは null。 */
export function nextActionOf(job: Job): NextAction | null {
  switch (statusOf(job)) {
    case 'estimating':
      return job.sentOn ? 'order' : 'markSent';
    case 'ordered':
      return job.schedule ? 'complete' : 'schedule';
    case 'done':
      return 'invoice';
    case 'invoiced':
      return 'pay';
    case 'paid':
      return null;
  }
}

/** 内容を直せない・消せない理由。直せるときは null。 */
export function lockedReasonOf(job: Job): string | null {
  switch (statusOf(job)) {
    case 'estimating':
    case 'ordered':
      return null;
    case 'done':
      return '直すには『受注に戻す』を押してください';
    case 'invoiced':
      return '直すには『請求を取り消す』『受注に戻す』の順に押してください';
    case 'paid':
      return '直すには『入金を取り消す』『請求を取り消す』『受注に戻す』の順に押してください';
  }
}
