import React, { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';

interface SectionInfoProps {
  label: string;
  description: string;
  size?: 'default' | 'compact';
}

const SectionInfo: React.FC<SectionInfoProps> = ({ label, description, size = 'default' }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const buttonSize = size === 'compact' ? 'h-4 w-4' : 'h-6 w-6';
  const iconSize = size === 'compact' ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5';

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  return (
    <span ref={containerRef} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-expanded={open}
        onClick={() => setOpen(current => !current)}
        className={`inline-flex ${buttonSize} items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-sm transition-all hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600 focus:outline-none focus:ring-4 focus:ring-indigo-500/10`}
      >
        <Info className={iconSize} />
      </button>

      {open && (
        <span className="absolute left-0 top-full z-30 mt-2 w-64 rounded-2xl border border-slate-100 bg-white p-3 text-left text-xs font-semibold leading-relaxed text-slate-600 shadow-xl shadow-slate-200/70">
          {description}
        </span>
      )}
    </span>
  );
};

export default SectionInfo;
