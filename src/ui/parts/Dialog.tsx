import { useEffect, useId, useRef, type ReactNode } from 'react';

interface DialogProps {
  title: string;
  /** `input` は入力の窓、`warn` は戻す・消すなどの確認の窓 */
  kind: 'input' | 'warn';
  submitLabel: string;
  onSubmit: () => void;
  /** Esc でも呼ばれる。 */
  onClose: () => void;
  closeLabel?: string;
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
  secondary,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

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
    >
      <h2 id={titleId}>{title}</h2>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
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
