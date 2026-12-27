import type { Metadata } from 'next';
import './globals.css';
import { AppProvider } from '@/components/AppProvider';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'Twiggy Genie — AI-Powered Food Ordering via MCP',
  description:
    'Order food safely through Claude, ChatGPT, Gemini, Cursor, or Twiggy Genie AI using Model Context Protocol (MCP).',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#FFF9F2] text-[#171717] antialiased">
        <AppProvider>
          <Navbar />
          <main>{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
