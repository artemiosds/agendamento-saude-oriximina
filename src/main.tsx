import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { runPhoneNormalizationMigration } from "@/lib/phoneNormalizationMigration";
import { isChunkLoadError, maybeReloadOnce } from "@/lib/chunkLoadRecovery";

// Run one-time phone normalization on startup (idempotent)
runPhoneNormalizationMigration();

// Global handler: catches chunk-load failures that escape React's boundary
// (e.g. unhandled promise rejections from dynamic imports after a fresh deploy)
window.addEventListener('vite:preloadError', (event) => {
  // If the reload limit was reached, preserve the original rejection for the
  // caller instead of turning a failed import into an undefined module.
  if (maybeReloadOnce()) event.preventDefault();
});

window.addEventListener('unhandledrejection', (event) => {
  const message = String((event.reason as any)?.message || event.reason || '');
  if (isChunkLoadError(message)) {
    event.preventDefault();
    maybeReloadOnce();
  }
});

window.addEventListener('error', (event) => {
  const message = String(event.message || (event.error as any)?.message || '');
  if (isChunkLoadError(message)) {
    event.preventDefault();
    maybeReloadOnce();
  }
});

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
