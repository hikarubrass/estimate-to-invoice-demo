import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { COMPANY_NAME } from '../domain/constants';
import { parsePath, type Route, type Router } from '../router';
import type { DemoStore } from '../storage/store';
import { AppContext, type AppContextValue, type EstimateDraft } from './context';
import { ignoreHeldEnter } from './heldKey';
import { CustomerFormPage } from './pages/CustomerFormPage';
import { CustomersPage } from './pages/CustomersPage';
import { DataPage } from './pages/DataPage';
import { DocumentPage } from './pages/DocumentPage';
import { HomePage } from './pages/HomePage';
import { JobDetailPage } from './pages/JobDetailPage';
import { JobFormPage } from './pages/JobFormPage';
import { JobsPage } from './pages/JobsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SchedulePage } from './pages/SchedulePage';
import { TopPage } from './pages/TopPage';
import { Dialog } from './parts/Dialog';
import { Icon, type IconName } from './parts/Icon';
import { NOT_SAVED_TEXT } from './parts/Page';
import { PressGuard } from './pressGuard';

const CHECK_TODAY_EVERY_MS = 60_000;

const MENU: { href: string; label: string; icon: IconName; pages: Route['page'][] }[] = [
  { href: '#/home', label: 'ホーム', icon: 'home', pages: ['home'] },
  {
    href: '#/jobs',
    label: '案件',
    icon: 'job',
    pages: ['jobs', 'job', 'job-new', 'job-edit', 'delivery', 'invoice'],
  },
  {
    href: '#/customers',
    label: '取引先',
    icon: 'customer',
    pages: ['customers', 'customer-new', 'customer-edit'],
  },
  { href: '#/schedule', label: '予定', icon: 'schedule', pages: ['schedule'] },
  { href: '#/data', label: 'データ', icon: 'data', pages: ['data'] },
];

function Menu({ page }: { page: Route['page'] }) {
  return (
    <nav className="nav" aria-label="メニュー">
      <p className="firm">{COMPANY_NAME}</p>
      <ul>
        {MENU.map(({ href, label, icon, pages }) => (
          <li key={href}>
            <a href={href} aria-current={pages.includes(page) ? 'page' : undefined}>
              <Icon name={icon} size={22} />
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function PageOf({ route }: { route: Route }) {
  switch (route.page) {
    case 'top':
      return <TopPage />;
    case 'home':
      return <HomePage />;
    case 'customers':
      return <CustomersPage />;
    case 'customer-new':
      return <CustomerFormPage />;
    case 'customer-edit':
      return <CustomerFormPage customerId={route.id} />;
    case 'jobs':
      return <JobsPage status={route.status} />;
    case 'job-new':
      return <JobFormPage />;
    case 'job-edit':
      return <JobFormPage jobId={route.id} />;
    case 'job':
      return <JobDetailPage jobId={route.id} />;
    case 'delivery':
    case 'invoice':
      return <DocumentPage jobId={route.id} kind={route.page} />;
    case 'schedule':
      return <SchedulePage week={route.week} />;
    case 'data':
      return <DataPage />;
    case 'not-found':
      return <NotFoundPage />;
  }
}

function layoutClassOf(page: Route['page']): string | undefined {
  switch (page) {
    case 'top':
      return 'top is-top';
    case 'job-new':
    case 'job-edit':
      return 'has-sum';
    case 'delivery':
    case 'invoice':
      return 'is-doc';
    default:
      return undefined;
  }
}

/** 「今日」を取り直す。入力の画面が開いているあいだは、見本の日付を作り直さない。 */
function useToday(store: DemoStore): () => () => void {
  const openForms = useRef(0);

  useEffect(() => {
    const refresh = () => store.refreshToday({ keepSample: openForms.current > 0 });
    const timer = window.setInterval(refresh, CHECK_TODAY_EVERY_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [store]);

  return useCallback(() => {
    openForms.current += 1;
    return () => {
      openForms.current -= 1;
      // 入力の画面から次の入力の画面へ移る途中では、作り直さない。
      window.setTimeout(() => {
        if (openForms.current === 0) store.refreshToday();
      });
    };
  }, [store]);
}

export function App({ store, router }: { store: DemoStore; router: Router }) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { path, blocked } = useSyncExternalStore(router.subscribe, router.getSnapshot);
  const [announcement, setAnnouncement] = useState({ text: '', count: 0 });
  const [flash, setFlash] = useState<{ text: string; path: string } | null>(null);
  const draft = useRef<EstimateDraft | null>(null);
  const [pressGuard] = useState(() => new PressGuard());
  const holdSample = useToday(store);

  const announce = useCallback((text: string) => {
    setAnnouncement(({ count }) => ({ text, count: count + 1 }));
  }, []);
  const announceSaved = useCallback(
    (text: string) => announce(store.getSnapshot().unsaved ? NOT_SAVED_TEXT : text),
    [announce, store],
  );
  const showFlash = useCallback(
    (text: string, target = router.getSnapshot().path) => setFlash({ text, path: target }),
    [router],
  );

  useEffect(() => {
    setFlash((current) => (current?.path === path ? current : null));
    // 書きかけの見積を残すのは、取引先を登録しに行っているあいだだけ。
    if (path !== '/customers/new') draft.current = null;
  }, [path]);

  const visibleFlash = flash?.path === path ? flash.text : null;
  const context = useMemo<AppContextValue>(
    () => ({
      store,
      router,
      snapshot,
      path,
      draft,
      pressGuard,
      announce,
      announceSaved,
      flash: visibleFlash,
      showFlash,
      holdSample,
    }),
    [store, router, snapshot, path, pressGuard, announce, announceSaved, visibleFlash, showFlash, holdSample],
  );

  const route = parsePath(path);
  // 絞り込みや週の移動では、同じ画面のまま中身だけを変える。
  const pageKey = `${path.split('?')[0]}:${snapshot.replacements}`;

  return (
    <AppContext value={context}>
      <div className={layoutClassOf(route.page)} onKeyDown={ignoreHeldEnter}>
        <button
          type="button"
          className="btn skip"
          onClick={() => document.querySelector<HTMLElement>('h1')?.focus()}
        >
          本文へ移動
        </button>
        <div className="band">
          <p>制作サンプル・架空の会社です</p>
          {route.page !== 'top' && <a href="#/">入口へ</a>}
        </div>
        {route.page !== 'top' && <Menu page={route.page} />}
        <main>
          <PageOf key={pageKey} route={route} />
        </main>
        <p className="vh" role="status">
          <span key={announcement.count}>{announcement.text}</span>
        </p>
        {blocked && (
          <Dialog
            kind="warn"
            title="保存していない入力があります。このまま移動しますか？"
            submitLabel="移動する"
            addsHistory={false}
            onSubmit={() => router.proceed()}
            onClose={() => router.stay()}
          />
        )}
      </div>
    </AppContext>
  );
}
