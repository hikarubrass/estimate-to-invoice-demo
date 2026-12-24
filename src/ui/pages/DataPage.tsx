import { useState } from 'react';
import { csvFileName, jobsToCsv } from '../../domain/csv';
import { useApp } from '../context';
import { Note } from '../parts/Note';
import { PRIVACY_TEXT, PageHead } from '../parts/Page';
import { RESET_LABEL, ResetDialog } from '../parts/ResetDialog';
import { Slip } from '../parts/Slip';

function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // すぐに消すと、書き出しが始まる前に中身がなくなるブラウザがある。
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function DataPage() {
  const { snapshot, announce } = useApp();
  const { data, today } = snapshot;
  const [isResetting, setIsResetting] = useState(false);
  const isEmpty = data.jobs.length === 0;

  const writeCsv = () => {
    downloadText(csvFileName(today), jobsToCsv(data));
    announce('CSVを書き出しました');
  };
  return (
    <>
      <PageHead title="データ" notices={<Note>{PRIVACY_TEXT}</Note>} />
      <Slip title="案件の一覧をCSVにする">
        <div className="pad">
          <p>
            {isEmpty
              ? '書き出す案件がありません'
              : '全部の案件を番号順に書き出します。案件の画面の絞り込みは効きません。'}
          </p>
          <button type="button" className="btn" disabled={isEmpty} onClick={writeCsv}>
            CSVを書き出す
          </button>
        </div>
      </Slip>
      <Slip title="デモのデータ">
        <div className="pad">
          <p>追加・変更した内容を消して、見本のデータに戻します。</p>
          <button type="button" className="btn warn" onClick={() => setIsResetting(true)}>
            {RESET_LABEL}
          </button>
        </div>
      </Slip>
      {isResetting && <ResetDialog onClose={() => setIsResetting(false)} />}
    </>
  );
}
