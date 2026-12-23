import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ShellQueryProvider, createShellQueryClient } from "@groot/shell/lib/query-client";
import App from "./App";
import { ApiError } from "./lib/api";
// Inter loads from JS, not from the shell CSS: an @import there is inlined by
// Tailwind before Vite sees it, so the fonts' relative url()s were never
// emitted and production served index.html in their place.
import "@fontsource-variable/inter";
import "./styles.css";

// Light only: the shell's theme (initTheme) is not used, so `.dark` is never applied.

// The shell's defaults, fresher (hits arrive all the time). Its provider resets
// the cache on every sign-in and sign-out, so no account sees another's data.
const queryClient = createShellQueryClient({
  queries: {
    // a 4xx (not found, forbidden) won't change on a second try
    retry: (count, error) => count < 1 && !(error instanceof ApiError && error.status < 500),
    staleTime: 15_000,
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ShellQueryProvider client={queryClient}>
      <App />
    </ShellQueryProvider>
  </StrictMode>,
);
