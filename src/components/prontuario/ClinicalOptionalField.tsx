import React, { createContext, useContext, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export function hasClinicalValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.some(hasClinicalValue);
  if (typeof value === 'object') return Object.values(value).some(hasClinicalValue);
  // Zero and false can be explicitly recorded clinical observations.
  return true;
}

interface Props {
  label: string;
  value: unknown;
  required?: boolean;
  favorite?: boolean;
  error?: string;
  optional?: boolean;
  children: React.ReactNode;
}

const OptionalGroupContext = createContext<boolean | null>(null);

export function ClinicalOptionalGroup({ label, labels, children }: {
  label: string; labels: string[]; children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return <OptionalGroupContext.Provider value={expanded}>
    <div className="space-y-3">
      {labels.length > 0 && <button type="button" aria-expanded={expanded} aria-controls={id}
        onClick={() => setExpanded(current => !current)}
        className="flex w-full items-start justify-between gap-3 rounded-md border border-border bg-background p-3 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0"><span className="block text-sm font-medium">{label}</span>
          <span className="block text-xs text-muted-foreground">{labels.join(' · ')}</span>
        </span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 ${expanded ? 'rotate-180' : ''}`} />
      </button>}
      <div id={id}>{children}</div>
    </div>
  </OptionalGroupContext.Provider>;
}

/** Presentation only: keep inputs mounted so buffered text is never discarded. */
export default function ClinicalOptionalField({ label, value, required, favorite, error, optional = true, children }: Props) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const groupExpanded = useContext(OptionalGroupContext);
  const protectedField = !optional || required || favorite || Boolean(error) || hasClinicalValue(value);
  const open = protectedField || (groupExpanded ?? expanded);
  return <div className="min-w-0" hidden={!open && groupExpanded !== null}>
    {!protectedField && groupExpanded === null && <button type="button" aria-expanded={open} aria-controls={id}
      onClick={() => setExpanded(current => !current)}
      className="flex w-full items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2 text-left text-sm font-medium text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span>{label} <span className="text-xs font-normal text-muted-foreground">· opcional</span></span>
      <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 ${open ? 'rotate-180' : ''}`} />
    </button>}
    <div id={id} hidden={!open} className={!protectedField && open ? 'pt-3' : undefined}>{children}</div>
  </div>;
}
