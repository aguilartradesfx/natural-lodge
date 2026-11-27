import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

// Geist: la letra del panel (la misma del CRM de EcoViva).
const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

const title = "CRM · Natural Lodge Caño Negro";
const description =
  "Plataforma de Natural Lodge Caño Negro: contactos, bandeja de WhatsApp, Instagram y Messenger, reservas, pipeline, automatizaciones, redes, reseñas y asistente IA.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: title,
    template: "%s · Natural Lodge Caño Negro",
  },
  description,
  applicationName: "Natural Lodge · CRM",
  keywords: [
    "Natural Lodge Caño Negro",
    "chatbot",
    "asistente virtual",
    "panel de administración",
    "Caño Negro",
    "Costa Rica",
    "hospedaje",
    "turismo",
  ],
  authors: [{ name: "Natural Lodge Caño Negro" }],
  creator: "Natural Lodge Caño Negro",
  publisher: "Natural Lodge Caño Negro",
  formatDetection: { email: false, address: false, telephone: false },
  // Herramienta interna tras login: no debe indexarse.
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
  openGraph: {
    type: "website",
    locale: "es_CR",
    url: siteUrl,
    siteName: "Natural Lodge Caño Negro",
    title,
    description,
  },
  twitter: {
    card: "summary",
    title,
    description,
  },
};

export const viewport: Viewport = {
  themeColor: "#EFF0EA",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={geist.variable}>
      <body>{children}</body>
    </html>
  );
}
