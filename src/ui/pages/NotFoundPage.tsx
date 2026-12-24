import { PageHead } from '../parts/Page';

export function NotFoundPage() {
  return (
    <>
      <PageHead title="ページが見つかりません" />
      <a className="btn" href="#/home">
        ホームへ
      </a>
    </>
  );
}
