import './globals.css';
import { Analytics } from '@vercel/analytics/next';
import Footer from './components/Footer';
import BrandFooter from './components/BrandFooter';
import UpdateChecker from './components/UpdateChecker';
import { brandConfig } from '../lib/brandConfig';

export const metadata = {
  title: brandConfig.name,
  description: `${brandConfig.fullLegalName} — community forum for owners`,
};

// This was missing entirely. Without it, mobile browsers render the page
// at a desktop-width viewport (~980px) and scale the whole thing down to
// fit the screen, rather than actually laying it out responsively. Native
// form controls (date/time inputs especially) keep their real minimum
// size regardless of that scaling, which is exactly what caused them to
// visually poke out of their containers on mobile.
export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="icon" href="/favicon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content={`${brandConfig.name} Owners App`} />
        <meta name="theme-color" content="#143B4D" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Public+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-body min-h-screen">
        {children}
        <Footer />
        <BrandFooter />
        <UpdateChecker />
        <Analytics />
      </body>
    </html>
  );
}
