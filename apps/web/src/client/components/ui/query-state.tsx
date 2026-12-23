import { Button } from "./button";
import { EmptyState } from "./empty-state";

export function QueryError({
  error,
  fallback,
  onRetry,
  isRetrying,
  variant = "card",
}: {
  error?: unknown;
  fallback: string;
  onRetry?: () => void;
  isRetrying?: boolean;
  variant?: "card" | "plain";
}) {
  const message =
    error instanceof Error && error.message && error.message !== "Failed to fetch"
      ? error.message
      : fallback;
  return (
    <EmptyState
      kind="error"
      variant={variant === "card" ? "card" : "plain"}
      size="sm"
      title={fallback}
      description={message !== fallback ? message : undefined}
      action={
        onRetry && (
          <Button variant="outline" size="sm" pending={isRetrying} onClick={onRetry}>
            Try again
          </Button>
        )
      }
    />
  );
}
