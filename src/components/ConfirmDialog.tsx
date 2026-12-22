import React from 'react';
import { uiLang } from '../i18n';
import { safePad } from '../utils/safeArea';

interface Props {
  title:        string;
  message:      string;
  confirmLabel?: string;
  cancelLabel?:  string;
  danger?:      boolean;
  onConfirm:    () => void;
  onCancel:     () => void;
}

/**
 * Generic "are you sure?" modal. Used before any permanent delete (saved
 * quotes, journal entries, commitments/alarms) so a single mis-tap can't
 * silently destroy something the user can't get back — especially photos.
 */
export const ConfirmDialog: React.FC<Props> = ({
  title, message, confirmLabel = uiLang() === 'ar' ? 'حذف' : 'Delete', cancelLabel = uiLang() === 'ar' ? 'إلغاء' : 'Cancel', danger = true, onConfirm, onCancel,
}) => (
  <div className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-sm flex items-center justify-center p-6"
    style={{ padding: safePad(24) }} onClick={onCancel}>
    <div onClick={e => e.stopPropagation()}
      className="w-full max-w-[300px] rounded-3xl p-5 flex flex-col items-center text-center gap-3.5 bg-[#0d0d0d] border border-white/10">
      <div className="w-12 h-12 rounded-full flex items-center justify-center text-lg"
        style={{
          background: danger ? 'rgba(5, 155, 82,0.1)' : 'rgba(139,92,246,0.1)',
          border: `1px solid ${danger ? 'rgba(5, 155, 82,0.3)' : 'rgba(139,92,246,0.3)'}`,
          color: danger ? '#059B52' : '#8B5CF6',
        }}>
        ⚠️
      </div>
      <div>
        <div className="text-white font-black text-sm mb-1">{title}</div>
        <div className="text-white/50 text-[12px] leading-relaxed">{message}</div>
      </div>
      <div className="flex gap-2 w-full mt-1">
        <button onClick={onCancel}
          className="flex-1 py-2.5 rounded-xl text-xs font-bold text-white/60 bg-white/6 cursor-pointer active:scale-[0.98]">
          {cancelLabel}
        </button>
        <button onClick={onConfirm}
          className="flex-1 py-2.5 rounded-xl text-xs font-black text-white cursor-pointer active:scale-[0.98]"
          style={{ background: danger ? '#059B52' : '#8B5CF6' }}>
          {confirmLabel}
        </button>
      </div>
    </div>
  </div>
);

export default ConfirmDialog;
