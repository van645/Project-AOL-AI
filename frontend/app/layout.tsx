import "./globals.css";
import MatrixRain from "./MatrixRain";
import ClickShot from "./ClickShot";

export const metadata = {
  title: "DroidGuard-ID | Analisis Risiko Aplikasi Android",
  description: "Analisis risiko aplikasi Android berdasarkan perilaku aplikasi.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>
        <MatrixRain />
        <ClickShot />
        {children}
      </body>
    </html>
  );
}