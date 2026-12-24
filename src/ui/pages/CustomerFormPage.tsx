import { useState } from 'react';
import { flushSync } from 'react-dom';
import {
  createCustomer,
  hasSameName,
  updateCustomer,
  type CustomerInput,
} from '../../domain/customers';
import type { Customer, FieldError, Honorific } from '../../domain/types';
import type { Problem } from '../../storage/store';
import { useApp, useHoldSample, useLeaveGuard } from '../context';
import {
  SelectField,
  TextArea,
  TextField,
  focusProblem,
  messageFor,
} from '../parts/Field';
import { Note } from '../parts/Note';
import { PRIVACY_TEXT, PageHead } from '../parts/Page';
import { Slip } from '../parts/Slip';
import { NotFoundPage } from './NotFoundPage';

const EMPTY: CustomerInput = {
  name: '',
  honorific: '御中',
  contact: '',
  phone: '',
  address: '',
  note: '',
};

export function CustomerFormPage({ customerId }: { customerId?: string }) {
  const { snapshot } = useApp();
  // 開いたときの内容を使う。別のタブの変更で、入力の途中の画面を消さない。
  const [customer] = useState(() =>
    snapshot.data.customers.find((other) => other.id === customerId),
  );
  if (customerId && !customer) return <NotFoundPage />;
  return <CustomerForm customer={customer} />;
}

function CustomerForm({ customer }: { customer: Customer | undefined }) {
  const { store, router, snapshot, draft: draftRef, announceSaved } = useApp();
  const [initial] = useState<CustomerInput>(() => {
    if (!customer) return EMPTY;
    const { id: _, ...input } = customer;
    return input;
  });
  const [draft] = useState(() => (customer ? null : draftRef.current));
  const [openedAt] = useState(snapshot.baseRevision);
  const [input, setInput] = useState(initial);
  const [errors, setErrors] = useState<FieldError[]>([]);
  useHoldSample();

  const isDirty = JSON.stringify(input) !== JSON.stringify(initial);
  const isEstimateDirty = draft?.isDirty ?? false;
  useLeaveGuard(isDirty || isEstimateDirty, (to) =>
    to === draft?.returnTo ? !isDirty : !isDirty && !isEstimateDirty,
  );

  const set = <K extends keyof CustomerInput>(field: K) => (value: CustomerInput[K]) => {
    setInput((current) => ({ ...current, [field]: value }));
    setErrors((current) => current.filter((error) => error.field !== field));
  };

  const showProblem = (result: Problem) => {
    const found = result.kind === 'refused' ? result.errors : [];
    flushSync(() => setErrors(found));
    focusProblem(found);
  };

  const save = () => {
    if (customer) {
      const result = store.apply((data) => updateCustomer(data, customer.id, input), openedAt);
      if (result.kind !== 'done') return showProblem(result);
      announceSaved('取引先を保存しました');
      router.navigate('/customers', { replace: true });
      return;
    }

    const result = store.apply((data) => createCustomer(data, input), openedAt);
    if (result.kind !== 'done') return showProblem(result);
    announceSaved('取引先を登録しました');
    if (!draft) {
      router.navigate('/customers', { replace: true });
      return;
    }
    draftRef.current = {
      ...draft,
      input: { ...draft.input, customerId: result.value.customerId },
      isDirty: true,
      // この登録で進んだ分だけ、見積が覚えた番号も進める。別のタブの変更は見逃さない。
      openedAt:
        draft.openedAt === openedAt ? store.getSnapshot().baseRevision : draft.openedAt,
    };
    router.back();
  };

  const sameName = hasSameName(snapshot.data, input.name, customer?.id);
  const formError = messageFor(errors, 'form');
  return (
    <>
      <PageHead
        title={customer ? '取引先の編集' : '取引先の登録'}
        notices={
          <>
            <Note>
              {PRIVACY_TEXT}
              {draft && (
                <>
                  <br />
                  登録すると、書きかけの見積に戻ります
                </>
              )}
            </Note>
            {formError && <Note kind="bad">{formError}</Note>}
          </>
        }
      />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Slip title="取引先の情報">
          <div className="pad narrow">
            <TextField
              field="name"
              label="名前"
              required
              message={messageFor(errors, 'name')}
              value={input.name}
              onChange={set('name')}
            />
            {sameName && <Note>同じ名前の取引先があります</Note>}
            <SelectField
              field="honorific"
              label="敬称"
              message={undefined}
              value={input.honorific}
              onChange={(value) => set('honorific')(value as Honorific)}
            >
              <option>御中</option>
              <option>様</option>
            </SelectField>
            <TextField
              field="contact"
              label="担当者"
              message={messageFor(errors, 'contact')}
              value={input.contact}
              onChange={set('contact')}
            />
            <TextField
              field="phone"
              type="tel"
              label="電話"
              message={messageFor(errors, 'phone')}
              value={input.phone}
              onChange={set('phone')}
            />
            <TextField
              field="address"
              label="住所"
              message={messageFor(errors, 'address')}
              value={input.address}
              onChange={set('address')}
            />
            <TextArea
              field="note"
              label="メモ"
              message={messageFor(errors, 'note')}
              value={input.note}
              onChange={set('note')}
            />
          </div>
        </Slip>
        <div className="form-foot">
          <button type="submit" className="btn main">
            {customer ? '変更を保存' : '取引先を登録'}
          </button>
          <CancelLink returnTo={draft?.returnTo} />
        </div>
      </form>
    </>
  );
}

/** 見積から来たときは、1つ前の履歴にある見積へ戻る。 */
function CancelLink({ returnTo }: { returnTo: string | undefined }) {
  if (!returnTo) {
    return (
      <a className="btn" href="#/customers">
        やめる
      </a>
    );
  }
  return (
    <button type="button" className="btn" onClick={() => window.history.back()}>
      やめる
    </button>
  );
}
