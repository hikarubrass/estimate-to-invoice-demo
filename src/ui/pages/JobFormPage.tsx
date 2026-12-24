import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { LIMITS, TAX_RATE_PERCENT } from '../../domain/constants';
import {
  createJob,
  findJob,
  newJobInput,
  pricedLineOf,
  tidyUnitPrice,
  toJobInput,
  updateJob,
  type JobInput,
  type LineInput,
} from '../../domain/jobs';
import { calculateTotals, formatYen, lineAmount } from '../../domain/money';
import { lockedReasonOf } from '../../domain/status';
import type { FieldError, Job } from '../../domain/types';
import type { Problem } from '../../storage/store';
import { useApp, useHoldSample, useLeaveGuard } from '../context';
import {
  ErrorText,
  SelectField,
  TextArea,
  TextField,
  fieldId,
  focusProblem,
  messageFor,
} from '../parts/Field';
import { Icon } from '../parts/Icon';
import { Note } from '../parts/Note';
import { PageHead } from '../parts/Page';
import { Slip } from '../parts/Slip';
import { TotalList, Yen, isLongAmount } from '../parts/Yen';
import { NotFoundPage } from './NotFoundPage';

const ANNOUNCE_TOTAL_AFTER_MS = 1_000;
const ADD_LINE_ID = 'add-line';

export function JobFormPage({ jobId }: { jobId?: string }) {
  const { snapshot } = useApp();
  // 開いたときの内容を使う。別のタブの変更で、入力の途中の画面を消さない。
  const [job] = useState(() => (jobId ? findJob(snapshot.data, jobId) : undefined));
  if (jobId && !job) return <NotFoundPage />;

  const lockedReason = job && lockedReasonOf(job);
  if (job && lockedReason) return <LockedPage job={job} reason={lockedReason} />;
  return <JobForm job={job} />;
}

function LockedPage({ job, reason }: { job: Job; reason: string }) {
  return (
    <>
      <PageHead title="見積の編集" notices={<Note>{reason}</Note>} />
      <a className="btn" href={`#/jobs/${job.id}`}>
        案件に戻る
      </a>
    </>
  );
}

type KeyedLine = LineInput & { key: number };

let lastKey = 0;
function withKey(line: LineInput): KeyedLine {
  lastKey += 1;
  return { ...line, key: lastKey };
}

function JobForm({ job }: { job: Job | undefined }) {
  const { store, router, snapshot, path, draft, pressGuard, announce, announceSaved, showFlash } = useApp();
  const [restored] = useState(() => (draft.current?.returnTo === path ? draft.current : null));
  const [initial] = useState(() => (job ? toJobInput(job) : newJobInput()));
  const [openedAt] = useState(restored?.openedAt ?? snapshot.baseRevision);
  const [{ customerId, title, note }, setFields] = useState(restored?.input ?? initial);
  const [lines, setLines] = useState(() => (restored?.input ?? initial).lines.map(withKey));
  const [errors, setErrors] = useState<FieldError[]>([]);
  useHoldSample();

  const input: JobInput = {
    customerId,
    title,
    note,
    lines: lines.map(({ name, quantity, unitPrice }) => ({ name, quantity, unitPrice })),
  };
  const isDirty = comparable(input) !== comparable(initial);
  useLeaveGuard(isDirty, () => !isDirty);

  const totals = calculateTotals(
    lines.flatMap((line) => pricedLineOf(line) ?? []),
    TAX_RATE_PERCENT,
  );
  useAnnounceTotal(totals.total);

  const clearError = (field: string) =>
    setErrors((current) => current.filter((error) => error.field !== field));
  const setField = (field: 'customerId' | 'title' | 'note') => (value: string) => {
    setFields((current) => ({ ...current, [field]: value }));
    clearError(field);
  };
  const setLine = (index: number, field: keyof LineInput, value: string) => {
    setLines((current) =>
      current.map((line, other) => (other === index ? { ...line, [field]: value } : line)),
    );
    clearError(`lines.${index}.${field}`);
  };

  const addLine = () => {
    flushSync(() =>
      setLines((current) => [...current, withKey({ name: '', quantity: '1', unitPrice: '' })]),
    );
    document.getElementById(fieldId(`lines.${lines.length}.name`))?.focus();
    announce(`明細${lines.length + 1}を追加しました`);
  };

  const removeLine = (index: number) => {
    flushSync(() => {
      setLines((current) => current.filter((_, other) => other !== index));
      setErrors((current) => errorsWithoutLine(current, index));
    });
    const next = document.querySelector<HTMLElement>(`#${deleteButtonId(index)}:enabled`);
    (next ?? document.getElementById(ADD_LINE_ID))?.focus();
    announce(`明細${index + 1}を削除しました`);
  };

  const showProblem = (result: Problem) => {
    const found = result.kind === 'refused' ? result.errors : [];
    flushSync(() => setErrors(found));
    focusProblem(found);
  };

  const openDetail = (id: string) => {
    // 保存ボタンの2度押しで、詳細の画面の進めるボタンまで押したことにしない。
    pressGuard.hold();
    announceSaved('見積を保存しました');
    router.navigate(`/jobs/${id}`, { replace: true });
  };

  const save = () => {
    if (job) {
      const result = store.apply((data) => updateJob(data, job.id, input), openedAt);
      if (result.kind !== 'done') return showProblem(result);
      if (result.value.backToUnsent) {
        showFlash('内容を変えたので、お客様に未提示の状態に戻しました', `/jobs/${job.id}`);
      }
      openDetail(job.id);
      return;
    }
    const result = store.apply((data, today) => createJob(data, input, today), openedAt);
    if (result.kind !== 'done') return showProblem(result);
    openDetail(result.value.jobId);
  };

  const registerCustomer = (event: MouseEvent) => {
    // 新しいタブで開く操作は、ブラウザに任せる。
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    draft.current = { returnTo: path, input, isDirty, openedAt };
    router.navigate('/customers/new');
  };

  const formError = messageFor(errors, 'form') ?? messageFor(errors, 'lines');
  return (
    <>
      <PageHead
        title={job ? '見積の編集' : '見積の作成'}
        back={job && { href: `#/jobs/${job.id}`, label: '案件に戻る' }}
        notices={formError && <Note kind="bad">{formError}</Note>}
      />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="form">
          <div>
            <section className="slip" aria-label="取引先と件名">
              <div className="pad two">
                <div className="pick">
                  <SelectField
                    field="customerId"
                    label="取引先"
                    required
                    message={messageFor(errors, 'customerId')}
                    value={customerId}
                    onChange={setField('customerId')}
                  >
                    <option value="">取引先を選んでください</option>
                    {snapshot.data.customers.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </SelectField>
                  <a className="link" href="#/customers/new" onClick={registerCustomer}>
                    新しい取引先を登録
                  </a>
                </div>
                <TextField
                  field="title"
                  label="件名"
                  required
                  message={messageFor(errors, 'title')}
                  value={title}
                  onChange={setField('title')}
                />
              </div>
            </section>
            <section className="slip lines">
              <h2>明細</h2>
              <div className="hd" aria-hidden="true">
                <span>品名</span>
                <span>数量</span>
                <span>単価（円）</span>
                <span>金額</span>
                <span />
              </div>
              <ol>
                {lines.map((line, index) => (
                  <LineFields
                    key={line.key}
                    line={line}
                    index={index}
                    errors={errors}
                    canRemove={lines.length > 1}
                    onChange={(field, value) => setLine(index, field, value)}
                    onRemove={() => removeLine(index)}
                  />
                ))}
              </ol>
              <div className="add">
                <button
                  type="button"
                  id={ADD_LINE_ID}
                  className="btn wide"
                  disabled={lines.length >= LIMITS.lines}
                  onClick={addLine}
                >
                  <Icon name="plus" />
                  明細を追加
                </button>
                {lines.length >= LIMITS.lines && (
                  <p className="sub">明細は{LIMITS.lines}行までです</p>
                )}
              </div>
            </section>
            <section className="slip" aria-label="メモ">
              <div className="pad">
                <TextArea
                  field="note"
                  label="メモ"
                  message={messageFor(errors, 'note')}
                  value={note}
                  onChange={setField('note')}
                />
              </div>
            </section>
            <div className="phone-total slip">
              <div className="pad">
                <TotalList totals={totals} />
              </div>
            </div>
          </div>
          <aside className="side" aria-label="合計と保存">
            <Slip title="合計">
              <div className="pad">
                <TotalList totals={totals} />
                <button type="submit" className="btn main wide">
                  見積を保存
                </button>
              </div>
            </Slip>
          </aside>
        </div>
        <div className="sum-bar">
          <p className={isLongAmount(totals.total) ? 'long' : undefined}>
            合計
            <Yen amount={totals.total} />
          </p>
          <button type="submit" className="btn main">
            見積を保存
          </button>
        </div>
      </form>
    </>
  );
}

/** 単価は数で比べる。桁区切りが付いただけなら、書きかけにしない。 */
function comparable(input: JobInput): string {
  const lines = input.lines.map((line) => ({
    ...line,
    unitPrice: tidyUnitPrice(line.unitPrice),
  }));
  return JSON.stringify({ ...input, lines });
}

function deleteButtonId(index: number): string {
  return `delete-line-${index}`;
}

/** 消した行より後ろの明細は、番号が1つずつ前にずれる。 */
function errorsWithoutLine(errors: FieldError[], removed: number): FieldError[] {
  return errors.flatMap((error) => {
    const [, index, field] = /^lines\.(\d+)\.(\w+)$/.exec(error.field) ?? [];
    if (index === undefined || Number(index) < removed) return [error];
    if (Number(index) === removed) return [];
    return [{ ...error, field: `lines.${Number(index) - 1}.${field}` }];
  });
}

/** 合計は、入力が止まってから1回だけ読み上げる。 */
function useAnnounceTotal(total: number): void {
  const { announce } = useApp();
  const announced = useRef(total);
  useEffect(() => {
    if (total === announced.current) return;
    const timer = window.setTimeout(() => {
      announced.current = total;
      announce(`合計 ${formatYen(total)}`);
    }, ANNOUNCE_TOTAL_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [total, announce]);
}

interface LineFieldsProps {
  line: LineInput;
  index: number;
  errors: FieldError[];
  canRemove: boolean;
  onChange: (field: keyof LineInput, value: string) => void;
  onRemove: () => void;
}

function LineFields({ line, index, errors, canRemove, onChange, onRemove }: LineFieldsProps) {
  const priced = pricedLineOf(line);
  const frameOf = (name: keyof LineInput, text: string) => {
    const field = `lines.${index}.${name}`;
    return {
      field,
      message: messageFor(errors, field),
      value: line[name],
      onChange: (value: string) => onChange(name, value),
      label: (
        <span>
          <span className="vh">明細{index + 1}の</span>
          {text}
        </span>
      ),
    };
  };
  const quantity = frameOf('quantity', '数量');
  const unitPrice = frameOf('unitPrice', '単価（円）');
  const tidy = () => {
    const tidied = tidyUnitPrice(line.unitPrice);
    if (tidied !== line.unitPrice) onChange('unitPrice', tidied);
  };
  return (
    <li className="line">
      <TextField {...frameOf('name', '品名')} className="name" />
      <TextField {...quantity} numeric errorElsewhere />
      <TextField {...unitPrice} numeric errorElsewhere onBlur={tidy} />
      <button
        type="button"
        id={deleteButtonId(index)}
        className="btn warn icon del"
        aria-label={`明細${index + 1}を削除${canRemove ? '' : '（最後の1行は消せません）'}`}
        disabled={!canRemove}
        onClick={onRemove}
      >
        <Icon name="delete" />
      </button>
      <ErrorText field={quantity.field} message={quantity.message} />
      <ErrorText field={unitPrice.field} message={unitPrice.message} />
      <p className="amt">
        <span>金額</span>
        {priced ? <Yen amount={lineAmount(priced)} /> : <span className="num">−</span>}
      </p>
    </li>
  );
}
