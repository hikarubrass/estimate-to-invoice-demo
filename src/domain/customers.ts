import { LIMIT_MESSAGE, LIMITS } from './constants';
import { readText } from './input';
import { customerIdOf } from './numbering';
import { failure, refuse, success } from './result';
import { normalizeForSearch } from './text';
import type { AppData, Customer, FieldError, Result } from './types';

export type CustomerInput = Omit<Customer, 'id'>;

function readCustomer(input: CustomerInput): Result<CustomerInput> {
  const errors: FieldError[] = [];
  const customer: CustomerInput = {
    name: readText(errors, input.name, {
      field: 'name',
      label: '名前',
      max: LIMITS.customerName,
      required: true,
    }),
    honorific: input.honorific,
    contact: readText(errors, input.contact, {
      field: 'contact',
      label: '担当者',
      max: LIMITS.contact,
    }),
    phone: readText(errors, input.phone, { field: 'phone', label: '電話', max: LIMITS.phone }),
    address: readText(errors, input.address, {
      field: 'address',
      label: '住所',
      max: LIMITS.address,
    }),
    note: readText(errors, input.note, {
      field: 'note',
      label: 'メモ',
      max: LIMITS.note,
      multiLine: true,
    }),
  };
  return errors.length > 0 ? failure(errors) : success(customer);
}

export function createCustomer(
  data: AppData,
  input: CustomerInput,
): Result<{ data: AppData; customerId: string }> {
  if (data.customers.length >= LIMITS.customers) return refuse(LIMIT_MESSAGE);
  const read = readCustomer(input);
  if (!read.ok) return read;

  const customer: Customer = { id: customerIdOf(data.nextCustomerNo), ...read.value };
  return success({
    customerId: customer.id,
    data: {
      ...data,
      touched: true,
      nextCustomerNo: data.nextCustomerNo + 1,
      customers: [...data.customers, customer],
    },
  });
}

export function updateCustomer(
  data: AppData,
  customerId: string,
  input: CustomerInput,
): Result<AppData> {
  if (!data.customers.some((customer) => customer.id === customerId)) {
    return refuse('この取引先は見つかりません');
  }
  const read = readCustomer(input);
  if (!read.ok) return read;

  return success({
    ...data,
    touched: true,
    customers: data.customers.map((customer) =>
      customer.id === customerId ? { id: customerId, ...read.value } : customer,
    ),
  });
}

/** 同じ名前は登録できるが、画面で知らせる。 */
export function hasSameName(data: AppData, name: string, exceptId?: string): boolean {
  const target = normalizeForSearch(name);
  return (
    target !== '' &&
    data.customers.some(
      (customer) => customer.id !== exceptId && normalizeForSearch(customer.name) === target,
    )
  );
}

export function searchCustomers(data: AppData, query: string): Customer[] {
  const target = normalizeForSearch(query);
  return data.customers.filter((customer) =>
    [customer.name, customer.contact].some((text) => normalizeForSearch(text).includes(target)),
  );
}
