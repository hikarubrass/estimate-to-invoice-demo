import { addDays, formatDate, formatDateWithWeekday, mondayOf } from '../../domain/date';
import { jobsOn } from '../../domain/schedule';
import { useApp } from '../context';
import { WorkRow } from '../parts/JobRow';
import { PageHead } from '../parts/Page';
import { Slip } from '../parts/Slip';

export function SchedulePage({ week }: { week: string | null }) {
  const { router, snapshot, announce } = useApp();
  const { data, today } = snapshot;
  const monday = mondayOf(week ?? today);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const rangeOf = (start: string) =>
    `${formatDate(start, today)}〜${formatDate(addDays(start, 6), today)}`;

  const showWeek = (start: string) => {
    const path = start === mondayOf(today) ? '/schedule' : `/schedule?week=${start}`;
    router.navigate(path, { replace: true });
    announce(rangeOf(start));
  };

  return (
    <>
      <PageHead title="作業予定" lead={rangeOf(monday)} />
      <div className="weeks">
        <button type="button" className="btn" onClick={() => showWeek(addDays(monday, -7))}>
          前の週
        </button>
        <button type="button" className="btn" onClick={() => showWeek(mondayOf(today))}>
          今週
        </button>
        <button type="button" className="btn" onClick={() => showWeek(addDays(monday, 7))}>
          次の週
        </button>
      </div>
      {days.map((date) => {
        const jobs = jobsOn(data, date);
        const label = formatDateWithWeekday(date, today);
        return (
          <Slip
            key={date}
            title={date === today ? `今日 ${label}` : label}
            count={jobs.length}
            className={date === today ? 'today' : undefined}
          >
            {jobs.length === 0 ? (
              <p className="none">この日の作業はありません</p>
            ) : (
              <ul>
                {jobs.map((job) => (
                  <WorkRow key={job.id} job={job} />
                ))}
              </ul>
            )}
          </Slip>
        );
      })}
    </>
  );
}
