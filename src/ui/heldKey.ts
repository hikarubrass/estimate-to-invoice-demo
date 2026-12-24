import type { KeyboardEvent } from 'react';

/**
 * Enter を押し続けても、ボタンを押したことや窓の決定は1回だけにする。
 * 段が進むと次のボタンや入力欄へフォーカスが移り、くり返しがそのまま届いてしまうため。
 * Space は離したときに1回だけ押されるので、止めなくてよい。リンクと、改行を入れるメモの欄には触らない。
 */
export function ignoreHeldEnter(event: KeyboardEvent): void {
  if (!event.repeat || event.key !== 'Enter') return;
  if (event.target instanceof HTMLElement && event.target.matches('button, input, select')) {
    event.preventDefault();
  }
}
