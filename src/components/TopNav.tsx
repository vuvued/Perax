import React from 'react';
import { Wallet } from 'lucide-react';
import { Language, WalletAccount } from '../types/syntra';
import { TRANSLATIONS } from '../i18n/translations';
import { formatShortAddress, formatUsd } from '../lib/format';

export type AppView = 'trade' | 'pool' | 'staking' | 'portfolio' | 'protocol';

interface TopNavProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  account: WalletAccount | null;
  onOpenWalletModal: () => void;
  lang: Language;
  onChangeLang: (lang: Language) => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeView,
  onChangeView,
  account,
  onOpenWalletModal,
  lang,
  onChangeLang,
}) => {
  const t = TRANSLATIONS[lang].nav;

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'trade', label: t.trade },
    { id: 'pool', label: t.pool },
    { id: 'staking', label: t.staking },
    { id: 'portfolio', label: t.portfolio },
    { id: 'protocol', label: t.protocol },
  ];

  return (
    <header className="h-12 border-b border-zinc-200/80 bg-white px-4 lg:px-6 flex items-center justify-between gap-4 lg:gap-8 shrink-0">
      <button
        type="button"
        onClick={() => onChangeView('trade')}
        className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400 rounded cursor-pointer"
      >
        <img
          src="/assets/aistudio/zH_RbP9R_400x400_6ea51db2.jpg"
          alt="perax.trade logo"
          width="22"
          height="22"
          className="w-[22px] h-[22px] rounded-[5px] object-cover shrink-0 border border-zinc-900/10"
        />
        <span className="font-display text-sm font-bold tracking-tight text-zinc-950">
          perax.trade
        </span>
      </button>

      <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-7">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`relative h-12 px-1 text-[13px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none cursor-pointer ${
                isActive ? 'text-zinc-950 font-semibold' : 'text-zinc-500 hover:text-zinc-950'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-zinc-950" />
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2.5 shrink-0">
        <div
          role="group"
          aria-label="Language selector"
          className="inline-flex items-center p-0.5 rounded-md bg-zinc-100 border border-zinc-200/80"
        >
          <button
            type="button"
            onClick={() => onChangeLang('en')}
            className={`px-2 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
              lang === 'en'
                ? 'bg-white text-zinc-950 font-semibold shadow-xs'
                : 'text-zinc-500 hover:text-zinc-950'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('zh')}
            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              lang === 'zh'
                ? 'bg-white text-zinc-950 font-semibold shadow-xs'
                : 'text-zinc-500 hover:text-zinc-950'
            }`}
          >
            中文
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenWalletModal}
          className={`h-8 px-3.5 rounded-md text-xs font-medium transition-colors duration-150 flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
            account
              ? 'bg-[#F8F9FB] border border-zinc-200 hover:border-zinc-400 text-zinc-950'
              : 'bg-zinc-950 text-white hover:bg-zinc-800 font-semibold'
          }`}
        >
          <Wallet className={`w-3.5 h-3.5 ${account ? 'text-zinc-500' : 'text-white'}`} />
          {account ? (
            <span className="font-mono tabular-nums">
              {formatShortAddress(account.address)} · {formatUsd(account.vaultUsdcBalance)}
            </span>
          ) : (
            <span>{t.connectWallet}</span>
          )}
        </button>
      </div>
    </header>
  );
};
