// Checkbox: @groot/ui's Checkbox, controlled, with "select all"'s indeterminate state.
import { Checkbox as GrootCheckbox } from "@groot/ui/checkbox";

export function Checkbox({
  checked,
  indeterminate,
  onCheckedChange,
  ...props
}: Omit<React.ComponentProps<typeof GrootCheckbox>, "checked" | "onCheckedChange"> & {
  checked: boolean;
  indeterminate?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <GrootCheckbox
      checked={checked}
      indeterminate={indeterminate && !checked}
      onCheckedChange={(v) => onCheckedChange(v)}
      {...props}
    />
  );
}
