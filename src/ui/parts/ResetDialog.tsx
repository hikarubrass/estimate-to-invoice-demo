import { useApp, useHoldSample } from '../context';
import { Dialog } from './Dialog';

export const RESET_LABEL = '最初の状態に戻す';

export function ResetDialog({ onClose }: { onClose: () => void }) {
  const { store, showFlash } = useApp();
  useHoldSample();
  return (
    <Dialog
      kind="warn"
      title={RESET_LABEL}
      submitLabel={RESET_LABEL}
      onSubmit={() => {
        store.reset();
        showFlash('最初の状態に戻しました');
        onClose();
      }}
      onClose={onClose}
    >
      <p>追加・変更した内容はすべて消えます。元には戻せません</p>
    </Dialog>
  );
}
