// Copies a value; the icon swaps to a check while copied. Falls back to the
// legacy execCommand path on non-secure origins (self-hosted http://IP), and
// only claims success when a copy actually happened.
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button, type ButtonProps } from './ui/button';

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    // Non-secure context or denied permission — try the deprecated path.
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function CopyButton({ value, label = 'Copy', children, onCopyFail, ...props }: { value: string; label?: string; onCopyFail?: () => void } & Omit<ButtonProps, 'onClick' | 'value'>) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Button
      variant="outline"
      size={children ? 'sm' : 'icon-sm'}
      aria-label={label}
      title={label}
      {...props}
      onClick={async () => {
        const ok = await copyText(value);
        setCopied(ok);
        setFailed(!ok);
        if (!ok) onCopyFail?.();
        setTimeout(() => { setCopied(false); setFailed(false); }, ok ? 1500 : 3000);
      }}
    >
      {copied ? <Check className="text-success" /> : failed ? <Copy className="text-destructive" /> : <Copy />}
      {children && (copied ? 'Copied' : children)}
    </Button>
  );
}

/** A read-only code block with a copy button, for snippets and keys. */
export function CodeBlock({ code, label, className }: { code: string; label?: string; className?: string }) {
  return (
    <div className={className}>
      <div className="group relative rounded-lg border border-border bg-foreground/[0.03]">
        <pre className="overflow-x-auto px-3 py-2.5 pr-12 text-code leading-relaxed whitespace-pre-wrap break-all">{code}</pre>
        <div className="absolute top-1.5 right-1.5">
          <CopyButton value={code} label={label ?? 'Copy'} size="icon-xs" className="bg-card" />
        </div>
      </div>
    </div>
  );
}
