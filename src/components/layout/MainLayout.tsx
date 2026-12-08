import type { ReactNode } from 'react';

export type AppRouteKey =
| 'home'
| 'study'
| 'review'
| 'laws'
| 'simulados'
| 'errors'
| 'stats'
| 'admin';

interface NavItem {
key: AppRouteKey;
label: string;
}

const NAV_ITEMS: NavItem[] = [
{ key: 'home', label: 'Início' },
{ key: 'study', label: 'Estudar' },
{ key: 'review', label: 'Revisar' },
{ key: 'laws', label: 'Leis' },
{ key: 'simulados', label: 'Simulados' },
{ key: 'errors', label: 'Erros' },
{ key: 'stats', label: 'Desempenho' },
{ key: 'admin', label: 'Admin' },
];

interface MainLayoutProps {
activeRoute: AppRouteKey;
onSelectRoute: (route: AppRouteKey) => void;
title?: string;
subtitle?: string;
children: ReactNode;
}

export function MainLayout({
activeRoute,
onSelectRoute,
title = 'DECOREI Lei',
subtitle = 'Plataforma modular de estudo jurídico e revisão espaçada',
children,
}: MainLayoutProps) {
return (
<div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
  <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
    <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-lg font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>
      <nav className="flex flex-wrap items-center gap-1.5" aria-label="Navegação principal">
        {NAV_ITEMS.map((item) => {
          const isActive = activeRoute === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectRoute(item.key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </div>
  </header>
  <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">{children}</main>
</div>
);
}
