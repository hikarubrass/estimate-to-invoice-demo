import { expect, test } from 'vitest';
import { parsePath } from '../src/router';

test.each([
  ['/', { page: 'top' }],
  ['/home', { page: 'home' }],
  ['/customers/new', { page: 'customer-new' }],
  ['/customers/c1', { page: 'customer-edit', id: 'c1' }],
  ['/jobs', { page: 'jobs', status: null }],
  ['/jobs?status=done', { page: 'jobs', status: 'done' }],
  ['/jobs?status=unknown', { page: 'jobs', status: null }],
  ['/jobs/new', { page: 'job-new' }],
  ['/jobs/j1', { page: 'job', id: 'j1' }],
  ['/jobs/j1/edit', { page: 'job-edit', id: 'j1' }],
  ['/jobs/j1/delivery', { page: 'delivery', id: 'j1' }],
  ['/jobs/j1/invoice', { page: 'invoice', id: 'j1' }],
  ['/schedule?week=2027-01-11', { page: 'schedule', week: '2027-01-11' }],
  ['/schedule?week=9999-12-31', { page: 'schedule', week: null }],
  ['/schedule?week=abc', { page: 'schedule', week: null }],
  ['/data', { page: 'data' }],
])('X07 %s を読む', (path, route) => {
  expect(parsePath(path)).toEqual(route);
});

test.each(['/jobs/%', '/unknown', '', '//', '/constructor', '/jobs/j1/x', '/jobs/<script>'])(
  'X08 「%s」は、ページが見つからない',
  (path) => {
    expect(parsePath(path)).toEqual({ page: 'not-found' });
  },
);
