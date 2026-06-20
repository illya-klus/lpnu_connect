import React from 'react';
import { Outlet } from 'react-router-dom';
import Header from './Header';

const Layout: React.FC = () => (
  <div className="flex h-screen min-h-0 flex-col overflow-hidden bg-[#f3f2ef] text-[#191919]">
    <Header />
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1128px] px-2 py-4 sm:px-4 lg:px-6">
        <Outlet />
      </div>
    </main>
  </div>
);

export default Layout;
