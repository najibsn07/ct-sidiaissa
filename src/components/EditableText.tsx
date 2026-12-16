import React, { useEffect, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

interface EditableTextProps {
  value: string;
  canEdit: boolean;
  onSave: (newValue: string) => Promise<void> | void;
  className?: string;
  inputClassName?: string;
  multiline?: boolean;
  darkSurface?: boolean;
}

export function EditableText({
  value,
  canEdit,
  onSave,
  className = '',
  inputClassName = '',
  multiline = false,
  darkSurface = false,
}: EditableTextProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  if (!canEdit) {
    return <span className={className}>{value}</span>;
  }

  async function commit() {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === value) {
      setDraft(value);
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(trimmed);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !multiline) {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDraft(value);
      setEditing(false);
    }
  }

  if (editing) {
    return (
      <span
        className="inline-flex items-center gap-1.5 max-w-full align-middle"
        onClick={(e) => e.stopPropagation()}
      >
        {multiline ? (
          <textarea
            rows={2}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={saving}
            className={`px-2 py-1 text-sm font-normal text-slate-900 bg-white border border-[#2563A6] rounded shadow-xs min-w-0 w-full sm:min-w-[220px] max-w-full ${inputClassName}`}
          />
        ) : (
          <input
            type="text"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={saving}
            className={`px-2 py-0.5 text-sm font-normal text-slate-900 bg-white border border-[#2563A6] rounded shadow-xs min-w-0 w-full sm:min-w-[160px] max-w-full ${inputClassName}`}
          />
        )}
        <button
          type="button"
          disabled={saving}
          onClick={commit}
          className="p-1 bg-[#219653] hover:bg-[#1a7c43] text-white rounded shrink-0 cursor-pointer"
          title="Enregistrer"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setDraft(value);
            setEditing(false);
          }}
          className="p-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded shrink-0 cursor-pointer"
          title="Annuler"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </span>
    );
  }

  return (
    <span className={`group/edit inline-flex items-center gap-1.5 ${className}`}>
      <span>{value}</span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setDraft(value);
          setEditing(true);
        }}
        title="Modifier ce texte"
        aria-label={`Modifier : ${value}`}
        className={`p-1 rounded opacity-70 group-hover/edit:opacity-100 transition-opacity shrink-0 cursor-pointer no-print ${
          darkSurface
            ? 'text-blue-200 hover:text-white hover:bg-white/15'
            : 'text-[#2563A6] hover:bg-[#EAF2F8]'
        }`}
      >
        <Pencil className="w-3 h-3" />
      </button>
    </span>
  );
}

interface EditableLabelButtonProps {
  value: string;
  canEdit: boolean;
  onSave: (newValue: string) => Promise<void> | void;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
  wrapperClassName?: string;
  wrapperStyle?: React.CSSProperties;
  pencilClassName?: string;
  icon?: React.ReactNode;
  suffix?: React.ReactNode;
  title?: string;
}

export function EditableLabelButton({
  value,
  canEdit,
  onSave,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
  wrapperClassName = 'inline-flex items-center gap-1 max-w-full',
  wrapperStyle,
  pencilClassName,
  icon,
  suffix,
  title,
}: EditableLabelButtonProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  async function commit() {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === value) {
      setDraft(value);
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(trimmed);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDraft(value);
      setEditing(false);
    }
  }

  if (canEdit && editing) {
    return (
      <div
        className="inline-flex items-center gap-1.5 max-w-full py-1 px-1.5 bg-white/95 rounded border border-[#2563A6] shadow-xs"
        style={wrapperStyle}
      >
        <input
          type="text"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={saving}
          className="px-2 py-0.5 text-xs sm:text-sm font-normal text-slate-900 bg-white border border-slate-300 rounded min-w-[130px] max-w-[200px]"
        />
        <button
          type="button"
          disabled={saving}
          onClick={commit}
          className="p-1 bg-[#219653] hover:bg-[#1a7c43] text-white rounded shrink-0 cursor-pointer"
          title="Enregistrer"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setDraft(value);
            setEditing(false);
          }}
          className="p-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded shrink-0 cursor-pointer"
          title="Annuler"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  if (!canEdit) {
    return (
      <button
        type={type}
        disabled={disabled}
        onClick={onClick}
        style={wrapperStyle}
        title={title}
        className={className}
      >
        {icon}
        <span className="truncate">{value}</span>
        {suffix}
      </button>
    );
  }

  return (
    <div className={wrapperClassName} style={wrapperStyle}>
      <button
        type={type}
        disabled={disabled}
        onClick={onClick}
        title={title}
        className={className}
      >
        {icon}
        <span className="truncate">{value}</span>
        {suffix}
      </button>
      <button
        type="button"
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        title={`Modifier le libellé : ${value}`}
        aria-label={`Modifier le libellé : ${value}`}
        className={
          pencilClassName ||
          'p-1.5 rounded text-[#2563A6] hover:bg-[#EAF2F8] transition-colors shrink-0 cursor-pointer no-print'
        }
      >
        <Pencil className="w-3 h-3" />
      </button>
    </div>
  );
}
