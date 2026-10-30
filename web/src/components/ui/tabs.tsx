// Tabs. NavTabs are router links styled as underline tabs (pages with their
// own URL); SegmentedTabs is a controlled pill group for switching what a
// table shows, with optional counts.
import { createLink } from '@tanstack/react-router';
import type { ComponentProps } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

export function NavTabs({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <nav aria-label={label} className={cn('flex gap-1 overflow-x-auto border-b border-border', className)}>
      {children}
    </nav>
  );
}

// The router sets data-status="active" + aria-current="page" on the matching link.
function NavTabAnchor({ className, ...props }: ComponentProps<'a'>) {
  return (
    <a
      className={cn(
        'relative inline-flex h-9 shrink-0 items-center gap-1.5 px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground data-[status=active]:text-foreground',
        'after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground after:opacity-0 data-[status=active]:after:opacity-100',
        className,
      )}
      {...props}
    />
  );
}
export const NavTab = createLink(NavTabAnchor);

export function SegmentedTabs<T extends string>({ value, onChange, items, className }: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string; count?: number }[];
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const i = items.findIndex((it) => it.value === value);
    const el = i >= 0 ? refs.current[i] : null;
    if (el) setIndicator({ left: el.offsetLeft, width: el.offsetWidth });
  }, [value, items]);
  return (
    <div role="tablist" className={cn('relative inline-flex h-8 items-center gap-0.5 rounded-lg bg-foreground/[0.06] p-[3px]', className)}>
      {indicator && (
        <span
          aria-hidden
          className="absolute top-[3px] bottom-[3px] rounded-md bg-card shadow-xs transition-[left,width] duration-200 ease-out"
          style={{ left: indicator.left, width: indicator.width }}
        />
      )}
      {items.map((it, i) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            ref={(el) => { refs.current[i] = el; }}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(it.value)}
            className={cn(
              'relative z-10 inline-flex h-full cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors',
              active ? 'text-foreground' : 'text-foreground/60 hover:text-foreground',
            )}
          >
            {it.label}
            {it.count !== undefined && (
              <span className={cn('num rounded px-1 text-[0.6875rem]', active ? 'bg-foreground/[0.06] text-foreground/70' : 'text-foreground/45')}>
                {it.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
