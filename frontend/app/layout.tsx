import "./globals.css";
export const metadata = { title: "DroidGuard-ID" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="id"><body>{children}</body></html>;
}
