import type { ComponentProps, ReactNode } from 'react';
import type { FieldError } from '../../domain/types';
import { Icon } from './Icon';

/** 入力欄の id。まちがいの `field` から欄を探せるように、同じ名前から作る。 */
export function fieldId(field: string): string {
  return `f-${field.replaceAll('.', '-')}`;
}

export function messageFor(errors: FieldError[], field: string): string | undefined {
  return errors.find((error) => error.field === field)?.message;
}

/** 最初のまちがいの欄へ移る。欄に結び付かない理由なら、見出しの下の知らせを見せる。 */
export function focusProblem(errors: FieldError[]): void {
  const field = errors[0] && document.getElementById(fieldId(errors[0].field));
  if (field) field.focus();
  else document.querySelector('h1')?.scrollIntoView();
}

export function ErrorText({ field, message }: { field: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p className="err" id={`${fieldId(field)}-error`}>
      <Icon name="warn" size={16} />
      <span>{message}</span>
    </p>
  );
}

/** まちがいの言葉と、欄を結び付ける属性 */
function errorProps(field: string, message: string | undefined) {
  return message
    ? { 'aria-invalid': true, 'aria-describedby': `${fieldId(field)}-error` }
    : undefined;
}

interface FieldProps {
  field: string;
  label: ReactNode;
  message: string | undefined;
  required?: boolean;
  /** せまい欄のまちがいを、行の幅いっぱいに出すとき */
  errorElsewhere?: boolean;
  className?: string;
}

function FieldFrame({
  field,
  label,
  message,
  required,
  errorElsewhere,
  className,
  children,
}: FieldProps & { children: ReactNode }) {
  return (
    <div className={className ? `f ${className}` : 'f'}>
      <label htmlFor={fieldId(field)}>
        {label}
        {required && <span className="need">必須</span>}
      </label>
      {children}
      {!errorElsewhere && <ErrorText field={field} message={message} />}
    </div>
  );
}

type OnText = { onChange: (value: string) => void };

export function TextField({
  onChange,
  onBlur,
  numeric,
  type = 'text',
  step,
  value,
  ...frame
}: FieldProps & OnText & { value: string; numeric?: boolean; onBlur?: () => void } & Pick<
    ComponentProps<'input'>,
    'type' | 'step'
  >) {
  return (
    <FieldFrame {...frame}>
      <input
        id={fieldId(frame.field)}
        type={type}
        step={step}
        value={value}
        className={numeric ? 'r' : undefined}
        inputMode={numeric ? 'numeric' : undefined}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        {...errorProps(frame.field, frame.message)}
      />
    </FieldFrame>
  );
}

export function TextArea({
  onChange,
  value,
  ...frame
}: FieldProps & OnText & { value: string }) {
  return (
    <FieldFrame {...frame}>
      <textarea
        id={fieldId(frame.field)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...errorProps(frame.field, frame.message)}
      />
    </FieldFrame>
  );
}

export function SelectField({
  onChange,
  value,
  children,
  ...frame
}: FieldProps & OnText & { value: string; children: ReactNode }) {
  return (
    <FieldFrame {...frame}>
      <select
        id={fieldId(frame.field)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...errorProps(frame.field, frame.message)}
      >
        {children}
      </select>
    </FieldFrame>
  );
}
