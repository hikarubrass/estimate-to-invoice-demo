import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useApp } from '../context';

interface DialogProps {
  title: string;
  /** `input` は入力の窓、`warn` は戻す・消すなどの確認の窓 */
  kind: 'input' | 'warn';
  submitLabel: string;
  onSubmit: () => void;
  /** Esc とブラウザの「戻る」でも呼ばれる。 */
  onClose: () => void;
  closeLabel?: string;
  /** 「戻る」で閉じるための履歴を足す。書きかけの確認の窓だけは、足さない。 */
  addsHistory?: boolean;
  /** 閉じる以外の、もう1つの選び方 */
  secondary?: { label: string; onClick: () => void };
  children?: ReactNode;
}

/** 開くと、入力の窓は最初の欄、確認の窓は「やめる」へフォーカスを移す。閉じると元に戻す。 */
export function Dialog({
  title,
  kind,
  submitLabel,
  onSubmit,
  onClose,
  closeLabel = 'やめる',
  addsHistory = true,
  secondary,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { router, pressGuard } = useApp();
  const latestOnClose = useRef(onClose);

  useEffect(() => {
    latestOnClose.current = onClose;
  });
  useEffect(() => {
    if (!addsHistory) return;
    return router.openDialog(() => latestOnClose.current());
  }, [router, addsHistory]);
  // 開くボタンの2度押しで、窓の主ボタンまで押したことにしない。
  useEffect(() => pressGuard.hold(), [pressGuard]);

  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    const first = kind === 'input' ? 'input, select' : '[data-close]';
    dialog.querySelector<HTMLElement>(first)?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [kind]);

  return (
    <dialog
      ref={ref}
      className={kind}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        // スマホの「戻る」などで、ブラウザが先に閉じたとき
        if (!ref.current?.open) onClose();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pressGuard.isHeld) onSubmit();
        }}
      >
        {children}
        <div className="acts">
          <button type="submit" className={kind === 'warn' ? 'btn warn main' : 'btn main'}>
            {submitLabel}
          </button>
          {secondary ? (
            <button type="button" className="btn" onClick={secondary.onClick}>
              {secondary.label}
            </button>
          ) : (
            <button type="button" className="btn" data-close onClick={onClose}>
              {closeLabel}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
