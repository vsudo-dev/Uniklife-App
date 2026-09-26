import { cn } from "@/lib/utils";

/* A single metric — big value + label. `boxed` for inset tiles in dialogs. */
export function StatTile({
  value,
  label,
  boxed = false,
  className,
}: {
  value: React.ReactNode;
  label: string;
  boxed?: boolean;
  className?: string;
}) {
  const inner = (
    <>
      <p className={cn("font-extrabold leading-none", boxed ? "text-sm" : "text-lg")}>{value}</p>
      <p className="mt-1 text-[11px] text-ink-3">{label}</p>
    </>
  );
  if (boxed) return <div className={cn("rounded-xl bg-card-2 p-3", className)}>{inner}</div>;
  return <div className={className}>{inner}</div>;
}
