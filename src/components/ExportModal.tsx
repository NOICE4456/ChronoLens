import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileText } from 'lucide-react';
import { copyTextToClipboard, downloadTextFile } from '../lib/clipboard';
import { Modal } from './Modal';

interface ExportModalProps {
  open: boolean;
  caseCode: string;
  markdown: string;
  onClose: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

export function ExportModal({
  open,
  caseCode,
  markdown,
  onClose,
  onToast,
}: ExportModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) setCopied(false);
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!open) return null;

  const lineCount = markdown.split('\n').length;

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(markdown);
    if (ok) {
      setCopied(true);
      onToast('Markdown 复盘已复制到剪贴板', 'success');
    } else {
      onToast('复制失败，请手动选中预览文本复制', 'warning');
    }
  };

  const handleDownload = () => {
    downloadTextFile(`${caseCode}-review.md`, markdown);
    onToast('已下载 Markdown 文件', 'success');
  };

  return (
    <Modal
      title="Markdown 复盘预览"
      subtitle="已包含结论与假设状态、连线关系表、Mermaid 因果图与时间锚点，可直接粘贴到周报或事故复盘文档。"
      icon={<FileText size={17} />}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <span className="mr-auto hidden font-mono text-[10px] text-slate-600 sm:inline">
            {lineCount} lines · {markdown.length} chars
          </span>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleDownload}
          >
            <Download size={14} />
            下载 .md
          </button>
          <button type="button" className="btn-primary" onClick={handleCopy}>
            {copied ? (
              <Check size={15} strokeWidth={2.6} />
            ) : (
              <Copy size={14} />
            )}
            {copied ? '已复制' : '复制 Markdown'}
          </button>
        </>
      }
    >
      <pre className="markdown-preview scroll-slim max-h-[52vh] min-h-[240px]">
        {markdown}
      </pre>
    </Modal>
  );
}
