// Vanta is now loaded via <script> tags in index.html so it boots before React
// and is immune to Vite/StrictMode/HMR mount-cycle races. This component is
// kept as a no-op so existing imports keep working.
export function VantaBackdrop() {
  return null;
}
