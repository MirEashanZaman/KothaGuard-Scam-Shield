import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'KothaGuard: Scam Shield Dashboard',
  description:
    'Live monitoring console for forwarded mobile-banking scam calls, risk scoring, transcripts, and Twilio SMS alerts.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
