// Re-mounts on every navigation: a soft fade between pages (opacity only, so fixed overlays are unaffected).
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
