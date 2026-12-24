import type { ReactNode } from 'react';
import { Icon } from './Icon';

/** `bad` は困ったとき、`care` は予定の重なり。何も付けなければ、ふつうの知らせ。 */
export function Note({ kind, children }: { kind?: 'bad' | 'care'; children: ReactNode }) {
  return (
    <div className={kind ? `note ${kind}` : 'note'} role={kind ? 'alert' : 'status'}>
      <Icon name={kind ? 'warn' : 'info'} />
      <div>{children}</div>
    </div>
  );
}

/** 別のタブとの行き違い。入力は残したまま、読み直すかどうかを選んでもらう。 */
export function ConflictNote({ onLoadLatest }: { onLoadLatest: () => void }) {
  return (
    <Note kind="bad">
      別のタブで内容が変わりました。最新の内容を確かめてから、もう一度入力してください
      <button type="button" onClick={onLoadLatest}>
        最新を読み込む
      </button>
    </Note>
  );
}
