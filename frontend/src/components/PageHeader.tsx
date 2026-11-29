import type { LucideIcon } from "lucide-react";

interface Props {
  section?: string;
  title: string;
  description?: React.ReactNode;
  icon?: LucideIcon;
  actions?: React.ReactNode;
  className?: string;
}

/** Shared formal editorial page header matching the Case Overview design. */
export default function PageHeader({
  section,
  title,
  description,
  icon: Icon,
  actions,
  className = "",
}: Props) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-4 pb-5 mb-5 border-b border-slate-200 ${className}`}
    >
      <div className="min-w-0 flex items-center gap-3.5">
        {Icon && (
          <span className="w-10 h-10 rounded-xl bg-navy-900 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Icon size={19} />
          </span>
        )}
        <div className="min-w-0">
          {section && (
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-navy-700 mb-0.5">
              TeleMonitor · {section}
            </p>
          )}
          <h1 className="font-serif text-2xl font-bold text-slate-900 tracking-tight leading-tight">
            {title}
          </h1>
          {description && (
            <p className="text-sm text-slate-500 mt-0.5 max-w-3xl">{description}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2.5 flex-wrap">{actions}</div>}
    </div>
  );
}
