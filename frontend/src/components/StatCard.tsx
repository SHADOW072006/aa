interface Props {
  label: string;
  value: number | string;
  sub?: string;
  color?: string;
  accent?: string;
  icon?: React.ReactNode;
}

export default function StatCard({
  label,
  value,
  sub,
  color = "text-slate-900",
  accent,
  icon,
}: Props) {
  return (
    <div className={`tm-card p-4 ${accent ?? ""}`}>
      <div className="flex items-center gap-1.5 mb-1.5">
        {icon}
        <p className="tm-label">{label}</p>
      </div>
      <p className={`text-2xl font-bold tabular-nums leading-tight ${color}`}>{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
    </div>
  );
}
