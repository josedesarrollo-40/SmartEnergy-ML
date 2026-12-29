import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

import { AppShell } from "@/components/app-shell";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ThemeScript } from "@/components/theme/theme-script";
import { PwaProvider } from "@/components/pwa/pwa-provider";
import { UpdateToast } from "@/components/pwa/update-toast";
import { BackendStatusProvider } from "@/components/backend/backend-status-provider";

export const metadata: Metadata = {
  title: "SmartEnergy ML",
  description:
    "Plataforma de análisis y predicción del consumo eléctrico residencial.",
  applicationName: "SmartEnergy ML",
  icons: { apple: "/icons/apple-touch-icon.png" },
  // iOS: abrir como app independiente al añadir a la pantalla de inicio.
  appleWebApp: {
    capable: true,
    title: "SmartEnergy",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
  // Next solo emite mobile-web-app-capable; iOS antiguo exige la variante apple-.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // respeta áreas seguras (notch, barra de inicio)
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f5" },
    { media: "(prefers-color-scheme: dark)", color: "#15120f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-full">
        <ThemeProvider>
          <PwaProvider>
            <BackendStatusProvider>
              <AppShell>{children}</AppShell>
            </BackendStatusProvider>
            <UpdateToast />
          </PwaProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
