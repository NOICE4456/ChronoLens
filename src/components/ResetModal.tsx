import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Modal } from './Modal';

interface ResetModalProps {
  open: boolean;
  caseCode: string;
  caseTitle: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ResetModal({
  open,
  caseCode,
  caseTitle,
  onCancel,
  onConfirm,
}: ResetModalProps) {
  if (!open) return null;
  return (
    <Modal
      title="重置示例数据？"
      subtitle={`将恢复 ${caseCode}「${caseTitle}」的初始节点位置、连线、笔记与时间线状态。`}
      icon={<AlertTriangle size={17} />}
      onClose={onCancel}
      maxWidthClass="max-w-md"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onCancel}>
            取消
          </button>
          <button type="button" className="btn-danger" onClick={onConfirm}>
            <RotateCcw size={14} />
            重置当前 Case
          </button>
        </>
      }
    >
      <div className="rounded-xl border border-amber-300/15 bg-amber-400/[0.055] px-3.5 py-3 text-[12px] leading-relaxed text-slate-300">
        你新增的假设卡、对节点位置的拖拽调整、连线改动与复盘笔记都会被清空，并重新写入内置
        Mock 示例。此操作不可撤销，但不会影响其他 Case。
      </div>
    </Modal>
  );
}
