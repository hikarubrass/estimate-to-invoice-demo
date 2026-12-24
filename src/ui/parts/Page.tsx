import { useEffect, useRef, type ReactNode } from 'react';
import { useApp } from '../context';
import { Icon } from './Icon';
import { ConflictNote, Note } from './Note';

export const NOT_SAVED_TEXT = '保存できませんでした。この画面を閉じると、変更は消えます';
const SITE_NAME = '見積から請求まで｜制作サンプル';

// 最初に開いたときは、フォーカスを動かさない。先頭から読み始められるようにする。
let hasOpenedPage = false;

/** ページ名を変え、画面が切り替わったら先頭の見出しへフォーカスを移す。 */
export function usePageHeading(name: string, { exactTitle = false } = {}) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = exactTitle ? name : `${name}｜${SITE_NAME}`;
  }, [name, exactTitle]);

  useEffect(() => {
    if (hasOpenedPage) {
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
    hasOpenedPage = true;
  }, []);

  return heading;
}

/** どの画面でも、見出しのすぐ下に出す知らせ */
export function Notices({ children }: { children?: ReactNode }) {
  const { store, snapshot, flash, draft } = useApp();
  const loadLatest = () => {
    draft.current = null;
    store.loadLatest();
  };
  return (
    <div className="notices">
      {snapshot.unsaved && (
        <Note kind="bad">{NOT_SAVED_TEXT}</Note>
      )}
      {snapshot.conflict && <ConflictNote onLoadLatest={loadLatest} />}
      {snapshot.loadFailed && (
        <Note>保存されていたデータを読み込めなかったため、最初の状態で始めました</Note>
      )}
      {flash && <Note>{flash}</Note>}
      {children}
    </div>
  );
}

interface PageHeadProps {
  title: string;
  /** ページ名。見出しと変えるときだけ。 */
  documentTitle?: string;
  lead?: ReactNode;
  action?: ReactNode;
  back?: { href: string; label: string };
  notices?: ReactNode;
}

export function PageHead({ title, documentTitle, lead, action, back, notices }: PageHeadProps) {
  const heading = usePageHeading(documentTitle ?? title);
  return (
    <>
      {back && <BackLink {...back} />}
      <div className="head">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          {lead && <p>{lead}</p>}
        </div>
        {action}
      </div>
      <Notices>{notices}</Notices>
    </>
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <a className="back" href={href}>
      <Icon name="back" />
      {label}
    </a>
  );
}

export const PRIVACY_TEXT =
  '実在の人や会社の情報は入れないでください。入力はこのブラウザの中だけに保存されます。';
