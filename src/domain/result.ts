import type { FieldError, Result } from './types';

export function success<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function failure<T>(errors: FieldError[]): Result<T> {
  return { ok: false, errors };
}

/** 入力欄に結び付かない理由で断る。 */
export function refuse<T>(message: string): Result<T> {
  return failure([{ field: 'form', message }]);
}
