// Switch: @groot/ui's Switch with a `label` for screen readers; Field lays out a setting row.
import { Switch as GrootSwitch } from "@groot/ui/switch";
import { cn } from "../../lib/utils";

export function Switch({
  label,
  ...props
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return <GrootSwitch aria-label={label} {...props} />;
}

/** One setting: label + hint on the left, the control on the right. */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-6 py-3", className)}>
      <div className="min-w-0">
        <div className="text-[0.8125rem] font-medium">{label}</div>
        {hint && <div className="text-meta mt-0.5">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}
