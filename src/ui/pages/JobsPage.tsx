import { useState } from 'react';
import { countByStatus, searchJobs } from '../../domain/overview';
import { STATUSES, STATUS_LABELS, type JobStatus } from '../../domain/status';
import { useApp } from '../context';
import { TextField } from '../parts/Field';
import { Icon } from '../parts/Icon';
import { JobRow } from '../parts/JobRow';
import { PageHead } from '../parts/Page';
import { Slip } from '../parts/Slip';

export function JobsPage({ status }: { status: JobStatus | null }) {
  const { snapshot, router } = useApp();
  const [query, setQuery] = useState('');
  const found = searchJobs(snapshot.data, query, null);
  const jobs = searchJobs(snapshot.data, query, status);
  const counts = countByStatus(found);
  const isNarrowed = status !== null || query.trim() !== '';

  const showStatus = (next: JobStatus | null) =>
    router.navigate(next ? `/jobs?status=${next}` : '/jobs', { replace: true });
  const filters: { value: JobStatus | null; label: string; count: number }[] = [
    { value: null, label: 'すべて', count: found.length },
    ...STATUSES.map((value) => ({ value, label: STATUS_LABELS[value], count: counts[value] })),
  ];

  return (
    <>
      <PageHead
        title="案件"
        action={
          <a className="btn main" href="#/jobs/new">
            <Icon name="plus" />
            見積を作る
          </a>
        }
      />
      <div className="search" role="search">
        <TextField
          field="query"
          type="search"
          label="番号・件名・取引先名で検索"
          message={undefined}
          value={query}
          onChange={setQuery}
        />
        <div className="filter" role="group" aria-label="状態で絞り込む">
          {filters.map(({ value, label, count }) => (
            <button
              type="button"
              key={label}
              aria-pressed={value === status}
              onClick={() => showStatus(value)}
            >
              {label} <span className="num">{count}件</span>
            </button>
          ))}
        </div>
      </div>
      <Slip title={status ? STATUS_LABELS[status] : 'すべての案件'} count={jobs.length}>
        {jobs.length === 0 ? (
          <div className="none" role="status">
            条件に合う案件はありません
            {isNarrowed && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setQuery('');
                  showStatus(null);
                }}
              >
                条件を消す
              </button>
            )}
          </div>
        ) : (
          <ul>
            {jobs.map((job) => (
              <JobRow key={job.id} job={job} today={snapshot.today} showNo showMarks />
            ))}
          </ul>
        )}
      </Slip>
    </>
  );
}
