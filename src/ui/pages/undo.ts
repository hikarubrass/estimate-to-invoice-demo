import { formatDate, formatTimeRange } from '../../domain/date';
import {
  cancelInvoice,
  cancelPayment,
  undoCompletion,
  undoOrder,
  undoSent,
} from '../../domain/jobs';
import type { AppData, IsoDate, Job, Result } from '../../domain/types';
import { staffName } from '../../domain/constants';

export interface Undo {
  /** ボタン・窓の題・主ボタンに使う同じ言葉 */
  label: string;
  from: string;
  to: string;
  /** 実際に消える記録だけ */
  losses: string[];
  operation: (data: AppData, jobId: string) => Result<AppData>;
}

export function scheduleText(job: Job, today: IsoDate): string | null {
  if (!job.schedule) return null;
  const { date, start, end, staffId } = job.schedule;
  return `${formatDate(date, today)} ${formatTimeRange(start, end)} ${staffName(staffId)}`;
}

/** 1段戻す操作。未提示の見積には、戻すものがない。 */
export function undoOf(job: Job, today: IsoDate): Undo | null {
  const dated = (label: string, date: IsoDate) => `${label}（${formatDate(date, today)}）`;

  if (job.paidOn) {
    return {
      label: '入金を取り消す',
      from: '入金済み',
      to: '請求済み',
      losses: [dated('入金日', job.paidOn)],
      operation: cancelPayment,
    };
  }
  if (job.invoice) {
    const { no, issuedOn, dueOn } = job.invoice;
    return {
      label: '請求を取り消す',
      from: '請求済み',
      to: '作業済み',
      losses: [`請求番号（${no}）`, dated('請求日', issuedOn), dated('支払期限', dueOn)],
      operation: cancelInvoice,
    };
  }
  if (job.completion) {
    return {
      label: '受注に戻す',
      from: '作業済み',
      to: '受注',
      losses: [dated('完了日', job.completion.on), '書類に写した宛名'],
      operation: undoCompletion,
    };
  }
  if (job.orderedOn) {
    const schedule = scheduleText(job, today);
    return {
      label: '見積中に戻す',
      from: '受注',
      to: '見積中',
      losses: [dated('受注日', job.orderedOn), ...(schedule ? [`予定（${schedule}）`] : [])],
      operation: undoOrder,
    };
  }
  if (job.sentOn) {
    return {
      label: '「伝えた」を取り消す',
      from: '返事待ち',
      to: '未提示',
      losses: [dated('提示日', job.sentOn)],
      operation: undoSent,
    };
  }
  return null;
}
