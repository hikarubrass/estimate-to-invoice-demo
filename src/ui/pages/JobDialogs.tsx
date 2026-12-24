import { useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { STAFF } from '../../domain/constants';
import { endOfNextMonth, isIsoDate } from '../../domain/date';
import {
  completeWork,
  deleteJob,
  initialCompletion,
  initialInvoice,
  initialSchedule,
  issueInvoice,
  recordPayment,
  setSchedule,
} from '../../domain/jobs';
import { findOverlaps, overlapMessage, type ScheduledJob } from '../../domain/schedule';
import type { AppData, FieldError, IsoDate, Job, Result, Schedule } from '../../domain/types';
import { useApp, useHoldSample } from '../context';
import { Dialog } from '../parts/Dialog';
import {
  ErrorText,
  SelectField,
  TextField,
  fieldId,
  focusProblem,
  messageFor,
} from '../parts/Field';
import { ConflictNote, Note } from '../parts/Note';
import type { Undo } from './undo';

interface JobDialogProps {
  job: Job;
  /** 開いたボタンの言葉。題と主ボタンにも使う。 */
  label: string;
  onDone: () => void;
  onClose: () => void;
}

type Operation = (data: AppData, today: IsoDate) => Result<AppData>;

/** 窓の中の操作。断られたときは窓を閉じず、入力と理由を残す。 */
function useDialogOperation() {
  const { store, snapshot } = useApp();
  const [openedAt] = useState(snapshot.baseRevision);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [hasConflict, setHasConflict] = useState(false);
  useHoldSample();

  const showErrors = (found: FieldError[]) => {
    flushSync(() => setErrors(found));
    focusProblem(found);
  };
  const run = (operation: Operation, onDone: () => void) => {
    const result = store.apply(operation, openedAt);
    if (result.kind === 'done') onDone();
    else if (result.kind === 'conflict') setHasConflict(true);
    else showErrors(result.errors);
  };
  const checkLatest = () => {
    const isLatest = store.checkLatest(openedAt);
    setHasConflict(!isLatest);
    return isLatest;
  };
  const clearError = (field: string) =>
    setErrors((current) => current.filter((error) => error.field !== field));

  const formError = messageFor(errors, 'form');
  const problems: ReactNode = (
    <>
      {hasConflict && <ConflictNote onLoadLatest={() => store.loadLatest()} />}
      {formError && <Note kind="bad">{formError}</Note>}
    </>
  );
  return { run, checkLatest, errors, showErrors, clearError, problems };
}

export function ScheduleDialog({ job, label, onDone, onClose }: JobDialogProps) {
  const { snapshot } = useApp();
  const { data, today } = snapshot;
  const { run, checkLatest, errors, showErrors, clearError, problems } = useDialogOperation();
  const [input, setInput] = useState<Schedule>(() => initialSchedule(job, today));
  const [overlaps, setOverlaps] = useState<ScheduledJob[]>([]);
  const hasOverlap = overlaps.length > 0;

  const set = (field: keyof Schedule) => (value: string) => {
    setInput((current) => ({ ...current, [field]: value }));
    setOverlaps([]);
    clearError(field);
  };
  const register = () => run((latest, now) => setSchedule(latest, job.id, input, now), onDone);
  const submit = () => {
    if (hasOverlap) {
      document.getElementById(fieldId('start'))?.focus();
      return;
    }
    // 先に入力を確かめると、別のタブで変わったあとの内容で断る理由が出てしまう。
    if (!checkLatest()) return;
    const checked = setSchedule(data, job.id, input, today);
    if (!checked.ok) {
      showErrors(checked.errors);
      return;
    }
    const found = findOverlaps(data, job.id, input);
    if (found.length > 0) setOverlaps(found);
    else register();
  };

  const start = messageFor(errors, 'start');
  const end = messageFor(errors, 'end');
  return (
    <Dialog
      kind="input"
      title={label}
      submitLabel={hasOverlap ? '時間を直す' : label}
      onSubmit={submit}
      secondary={hasOverlap ? { label: 'このまま登録する', onClick: register } : undefined}
      onClose={onClose}
    >
      {problems}
      <TextField
        field="date"
        type="date"
        label="日付"
        message={messageFor(errors, 'date')}
        value={input.date}
        onChange={set('date')}
      />
      <div className="span">
        <TextField
          field="start"
          type="time"
          step={900}
          label="始まり"
          message={start}
          errorElsewhere
          value={input.start}
          onChange={set('start')}
        />
        <TextField
          field="end"
          type="time"
          step={900}
          label="終わり"
          message={end}
          errorElsewhere
          value={input.end}
          onChange={set('end')}
        />
        <ErrorText field="start" message={start} />
        <ErrorText field="end" message={end} />
      </div>
      <SelectField
        field="staffId"
        label="担当者"
        message={messageFor(errors, 'staffId')}
        value={input.staffId}
        onChange={set('staffId')}
      >
        <option value="">担当者を選んでください</option>
        {STAFF.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      {hasOverlap && (
        <Note kind="care">
          {overlaps.map((other) => (
            <p key={other.id}>{overlapMessage(other)}</p>
          ))}
        </Note>
      )}
    </Dialog>
  );
}

export function CompletionDialog({ job, label, onDone, onClose }: JobDialogProps) {
  const { snapshot } = useApp();
  const { run, errors, clearError, problems } = useDialogOperation();
  const [initial] = useState(() => initialCompletion(job, snapshot.today));
  const [date, setDate] = useState(initial.date);
  return (
    <Dialog
      kind="input"
      title={label}
      submitLabel={label}
      onSubmit={() => run((data, today) => completeWork(data, job.id, date, today), onDone)}
      onClose={onClose}
    >
      {problems}
      {initial.notice && date === initial.date && <Note>{initial.notice}</Note>}
      <TextField
        field="completedOn"
        type="date"
        label="完了日"
        message={messageFor(errors, 'completedOn')}
        value={date}
        onChange={(value) => {
          setDate(value);
          clearError('completedOn');
        }}
      />
    </Dialog>
  );
}

export function InvoiceDialog({ job, label, onDone, onClose }: JobDialogProps) {
  const { snapshot } = useApp();
  const { run, errors, clearError, problems } = useDialogOperation();
  const [input, setInput] = useState(() => initialInvoice(snapshot.today));

  // 支払期限を自分で直していなければ、請求日に合わせて翌月末に動かす。
  const setIssuedOn = (issuedOn: string) => {
    setInput(({ issuedOn: before, dueOn }) => {
      const isUntouched = isIsoDate(before) && dueOn === endOfNextMonth(before);
      const next = isUntouched && isIsoDate(issuedOn) ? endOfNextMonth(issuedOn) : dueOn;
      return { issuedOn, dueOn: next };
    });
    clearError('issuedOn');
  };
  return (
    <Dialog
      kind="input"
      title={label}
      submitLabel={label}
      onSubmit={() => run((data, today) => issueInvoice(data, job.id, input, today), onDone)}
      onClose={onClose}
    >
      {problems}
      <TextField
        field="issuedOn"
        type="date"
        label="請求日"
        message={messageFor(errors, 'issuedOn')}
        value={input.issuedOn}
        onChange={setIssuedOn}
      />
      <TextField
        field="dueOn"
        type="date"
        label="支払期限"
        message={messageFor(errors, 'dueOn')}
        value={input.dueOn}
        onChange={(dueOn) => {
          setInput((current) => ({ ...current, dueOn }));
          clearError('dueOn');
        }}
      />
    </Dialog>
  );
}

export function PaymentDialog({ job, label, onDone, onClose }: JobDialogProps) {
  const { snapshot } = useApp();
  const { run, errors, clearError, problems } = useDialogOperation();
  const [paidOn, setPaidOn] = useState(snapshot.today);
  return (
    <Dialog
      kind="input"
      title={label}
      submitLabel={label}
      onSubmit={() => run((data, today) => recordPayment(data, job.id, paidOn, today), onDone)}
      onClose={onClose}
    >
      {problems}
      <TextField
        field="paidOn"
        type="date"
        label="入金日"
        message={messageFor(errors, 'paidOn')}
        value={paidOn}
        onChange={(value) => {
          setPaidOn(value);
          clearError('paidOn');
        }}
      />
    </Dialog>
  );
}

export function UndoDialog({ job, undo, onDone, onClose }: Omit<JobDialogProps, 'label'> & { undo: Undo }) {
  const { run, problems } = useDialogOperation();
  return (
    <Dialog
      kind="warn"
      title={undo.label}
      submitLabel={undo.label}
      onSubmit={() => run((data) => undo.operation(data, job.id), onDone)}
      onClose={onClose}
    >
      {problems}
      <p>
        状態が「{undo.from}」から「{undo.to}」に戻ります。次のものが消えます。
      </p>
      <ul className="lose">
        {undo.losses.map((loss) => (
          <li key={loss}>{loss}</li>
        ))}
      </ul>
    </Dialog>
  );
}

export function DeleteDialog({ job, label, onDone, onClose }: JobDialogProps) {
  const { run, problems } = useDialogOperation();
  return (
    <Dialog
      kind="warn"
      title={label}
      submitLabel={label}
      onSubmit={() => run((data) => deleteJob(data, job.id), onDone)}
      onClose={onClose}
    >
      {problems}
      <p>
        {job.no}「{job.title}」を消します。消したものは戻せません。
      </p>
    </Dialog>
  );
}
