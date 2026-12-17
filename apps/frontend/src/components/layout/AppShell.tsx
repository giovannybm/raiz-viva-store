import type { ReactNode } from 'react';
import { Outlet } from 'react-router';
import { Footer } from './Footer';
import { Header } from './Header';

export interface AppShellProps {
  children?: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F7] text-[#1B1C1B]">
      <Header />
      <main className="min-h-[calc(100vh-4rem)] flex-1 overflow-x-hidden">
        {children ?? <Outlet />}
      </main>
      <Footer />
    </div>
  );
}
