// Menu — a small popover list anchored to a trigger. Closes on outside click,
// Escape, or item click; animates out with a closing class before unmount.
// transform-origin is set at open time to the trigger's corner so the popover
// scales out of its trigger, not from its center.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

type TriggerProps = { onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'menu'; 'aria-controls': string };

export function Menu({ trigger, children, align = 'start', side = 'bottom', className, width = 'w-56' }: {
  trigger: (props: TriggerProps, open: boolean) => React.ReactNode;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  align?: 'start' | 'end';
  /** `top` opens above the trigger, for triggers pinned to the bottom of the screen. */
  side?: 'top' | 'bottom';
  className?: string;
  width?: string;
}) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [origin, setOrigin] = useState('center');
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const close = () => { if (open && !closing) setClosing(true); };
  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(() => { setOpen(false); setClosing(false); }, 120);
    return () => clearTimeout(t);
  }, [closing]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  useLayoutEffect(() => {
    if (!open || closing) return;
    const t = ref.current?.getBoundingClientRect();
    const p = ref.current?.querySelector('[role=menu]')?.getBoundingClientRect();
    if (!t || !p) return;
    const x = Math.abs(p.left - t.left) < Math.abs(p.right - t.right) ? 'left' : 'right';
    const y = p.top >= t.top ? 'top' : 'bottom';
    setOrigin(`${y} ${x}`);
  }, [open, closing]);
  const shown = open || closing;
  return (
    <div ref={ref} className={cn('relative', className)}>
      {trigger({ onClick: () => (shown ? close() : setOpen(true)), 'aria-expanded': open, 'aria-haspopup': 'menu', 'aria-controls': id }, open)}
      {shown && (
        <div
          id={id}
          role="menu"
          style={{ transformOrigin: origin }}
          className={cn(
            'enter-pop absolute z-40 min-w-[10rem] overflow-hidden rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg',
            side === 'top' ? 'bottom-full mb-1.5' : 'mt-1.5',
            width,
            align === 'end' ? 'right-0' : 'left-0',
            closing && 'menu-closing',
          )}
          onClick={(e) => { if ((e.target as HTMLElement).closest('[data-menu-item]')) close(); }}
        >
          {typeof children === 'function' ? children(close) : children}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ className, children, active, destructive, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; destructive?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      data-menu-item
      className={cn(
        'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.8125rem] outline-none hover:bg-foreground/[0.06] focus-visible:bg-foreground/[0.06] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
        active && 'bg-foreground/[0.05] font-medium',
        destructive && 'text-destructive hover:bg-destructive/10 [&_svg]:text-destructive',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="my-1 h-px bg-border" />;
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-2 pt-1.5 pb-1 text-eyebrow">{children}</div>;
}
