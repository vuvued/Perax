import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AssetSymbol,
  Language,
  LeaderboardEntry,
  LimitOrder,
  LiquidityPoolState,
  MarketTicker,
  OrderType,
  Position,
  RiskSnapshot,
  ServerEventMessage,
  ServerPriceTickMessage,
  ServerTickMessage,
  Side,
  StakingPoolState,
  TradeRecord,
  WalletAccount,
} from './types/syntra';
import { api } from './lib/api';
import { TRANSLATIONS } from './i18n/translations';
import { TopNav, AppView } from './components/TopNav';
import { MarketStrip } from './components/MarketStrip';
import { TradingChart } from './components/TradingChart';
import { OrderTicket } from './components/OrderTicket';
import { PositionsLedger } from './components/PositionsLedger';
import { LiquidityPoolView } from './components/LiquidityPoolView';
import { StakingView } from './components/StakingView';
import { PortfolioView } from './components/PortfolioView';
import { ProtocolView } from './components/ProtocolView';
import { WalletModal } from './components/WalletModal';
import { TxReceiptModal } from './components/TxReceiptModal';

const FALLBACK_MARKETS: Record<AssetSymbol, MarketTicker> = {
  BTC: {
    symbol: 'BTC',
    pair: 'BTC-USD',
    name: 'Bitcoin',
    oracleSource: 'HyperEVM Oracle',
    markPrice: 91250,
    indexPrice: 91250,
    change24h: 0,
    high24h: 92500,
    low24h: 89800,
    volume24h: 1_840_000_000,
    fundingRate8h: 0.0001,
    nextFundingAt: Date.now() + 3_600_000,
    longOpenInterestUsd: 0,
    shortOpenInterestUsd: 0,
    maxOpenInterestUsd: 20_000_000,
    maxLeverage: 1000,
    maintenanceMarginRate: 0.0004,
    priceDecimals: 2,
    updatedAt: Date.now(),
  },
  ETH: {
    symbol: 'ETH',
    pair: 'ETH-USD',
    name: 'Ethereum',
    oracleSource: 'HyperEVM Oracle',
    markPrice: 3180,
    indexPrice: 3180,
    change24h: 0,
    high24h: 3250,
    low24h: 3110,
    volume24h: 960_000_000,
    fundingRate8h: 0.0001,
    nextFundingAt: Date.now() + 3_600_000,
    longOpenInterestUsd: 0,
    shortOpenInterestUsd: 0,
    maxOpenInterestUsd: 12_000_000,
    maxLeverage: 1000,
    maintenanceMarginRate: 0.0004,
    priceDecimals: 2,
    updatedAt: Date.now(),
  },
  SOL: {
    symbol: 'SOL',
    pair: 'SOL-USD',
    name: 'Solana',
    oracleSource: 'HyperEVM Oracle',
    markPrice: 214.5,
    indexPrice: 214.5,
    change24h: 0,
    high24h: 221,
    low24h: 205,
    volume24h: 480_000_000,
    fundingRate8h: 0.0001,
    nextFundingAt: Date.now() + 3_600_000,
    longOpenInterestUsd: 0,
    shortOpenInterestUsd: 0,
    maxOpenInterestUsd: 8_000_000,
    maxLeverage: 1000,
    maintenanceMarginRate: 0.0004,
    priceDecimals: 2,
    updatedAt: Date.now(),
  },
};

const FALLBACK_POOL: LiquidityPoolState = {
  tvlUsd: 0,
  availableLiquidityUsd: 0,
  reservedOiUsd: 0,
  utilizationRate: 0,
  slpTotalSupply: 0,
  slpPrice: 1,
  apr24h: 0,
  traderNetPnlOffsetUsd: 0,
  maxUtilizationRate: 0.8,
  insuranceFundUsd: 0,
};

const FALLBACK_STAKING: StakingPoolState = {
  totalStakedSynt: 0,
  totalSyntMintedFromLosses: 0,
  accUsdcPerSynt: 0,
  distributedUsdcRewards: 0,
  pendingUnallocatedUsdc: 0,
  feeShareRate: 0.5,
  baseSyntPerLossUsd: 10,
  stakersCount: 0,
  estimatedApr: 0,
};

const FALLBACK_RISK: RiskSnapshot = {
  oracleHealthy: true,
  oracleSource: 'HyperEVM Oracle',
  circuitBreakerActive: false,
  globalLongOiUsd: 0,
  globalShortOiUsd: 0,
  activePositionsCount: 0,
  liquidations24hCount: 0,
  lastBlockNumber: 51_443_400,
  chainId: 999,
  rpcUrl: 'https://rpc.hyperliquid.xyz/evm',
};

interface Toast {
  id: string;
  text: string;
  tone: 'profit' | 'loss' | 'neutral';
}

function getInitialLang(): Language {
  const saved = localStorage.getItem('syntra_lang');
  return saved === 'zh' ? 'zh' : 'en';
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('trade');
  const [selectedSymbol, setSelectedSymbol] = useState<AssetSymbol>('BTC');
  const [lang, setLang] = useState<Language>(getInitialLang);

  const handleChangeLang = useCallback((nextLang: Language) => {
    setLang(nextLang);
    localStorage.setItem('syntra_lang', nextLang);
    document.documentElement.lang = nextLang === 'zh' ? 'zh-CN' : 'en';
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  }, [lang]);

  const tApp = TRANSLATIONS[lang].app;
  const tNav = TRANSLATIONS[lang].nav;
  const tEnums = TRANSLATIONS[lang].enums;

  const [markets, setMarkets] = useState<Record<AssetSymbol, MarketTicker>>(FALLBACK_MARKETS);
  const [pool, setPool] = useState<LiquidityPoolState>(FALLBACK_POOL);
  const [staking, setStaking] = useState<StakingPoolState>(FALLBACK_STAKING);
  const [risk, setRisk] = useState<RiskSnapshot>(FALLBACK_RISK);
  const [recentLiquidations, setRecentLiquidations] = useState<TradeRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [orders, setOrders] = useState<LimitOrder[]>([]);
  const [trades, setTrades] = useState<TradeRecord[]>([]);

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [inspectTxHash, setInspectTxHash] = useState<string | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const accountAddressRef = useRef<string | null>(null);
  accountAddressRef.current = account?.address ?? null;
  const wsRef = useRef<WebSocket | null>(null);

  const priceListenersRef = useRef<
    Set<(prices: Record<AssetSymbol, number>, timestamp: number) => void>
  >(new Set());

  const subscribePriceTick = useCallback(
    (cb: (prices: Record<AssetSymbol, number>, timestamp: number) => void) => {
      priceListenersRef.current.add(cb);
      return () => {
        priceListenersRef.current.delete(cb);
      };
    },
    []
  );

  const pushToast = useCallback((text: string, tone: Toast['tone'] = 'neutral') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const refreshAccount = useCallback(async (address: string) => {
    try {
      const bundle = await api.getAccount(address);
      setAccount(bundle.account);
      setPositions(bundle.positions);
      setOrders(bundle.orders);
      setTrades(bundle.trades);
    } catch {
      // Ignore if session expired
    }
  }, []);

  useEffect(() => {
    api.setUnauthorizedHandler(() => {
      if (accountAddressRef.current) {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'auth:logout' }));
        }
        setAccount(null);
        setPositions([]);
        setOrders([]);
        setTrades([]);
        pushToast(tApp.sessionExpired, 'loss');
      }
    });
    return () => api.setUnauthorizedHandler(null);
  }, [pushToast, tApp.sessionExpired]);

  useEffect(() => {
    localStorage.removeItem('syntra_active_wallet');
    api
      .getMarkets()
      .then((res) => {
        setMarkets(res.markets);
        setPool(res.pool);
        if (res.staking) setStaking(res.staking);
        setRisk(res.risk);
        setRecentLiquidations(res.recentLiquidations);
        setLeaderboard(res.leaderboard || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const connectWs = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        const currentToken = api.getAuthToken();
        if (currentToken && ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'auth', token: currentToken }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as
            | ServerPriceTickMessage
            | ServerTickMessage
            | ServerEventMessage;
          if (msg.type === 'price:tick') {
            for (const cb of priceListenersRef.current) {
              cb(msg.prices, msg.timestamp);
            }
          } else if (msg.type === 'market:tick') {
            setMarkets(msg.markets);
            setPool(msg.pool);
            if (msg.staking) setStaking(msg.staking);
            setRisk(msg.risk);
            setRecentLiquidations(msg.recentLiquidations);
            if (msg.leaderboard) setLeaderboard(msg.leaderboard);
          } else if (
            msg.type === 'position:liquidated' ||
            msg.type === 'order:filled' ||
            msg.type === 'position:tpsl'
          ) {
            const activeAddr = accountAddressRef.current;
            if (activeAddr && msg.walletAddress.toLowerCase() === activeAddr.toLowerCase()) {
              refreshAccount(activeAddr);
              const tone =
                msg.type === 'position:liquidated'
                  ? 'loss'
                  : msg.type === 'position:tpsl'
                    ? msg.record.realizedPnl >= 0
                      ? 'profit'
                      : 'loss'
                    : 'profit';
              pushToast(msg.message, tone);
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (!unmounted) {
          reconnectTimer = setTimeout(connectWs, 2000);
        }
      };
    };

    connectWs();
    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [pushToast, refreshAccount]);

  const handleConnectWallet = async (
    address: string,
    signature: string,
    message: string,
    chainId = 999
  ) => {
    const bundle = await api.connectWallet(address, signature, message, chainId);
    api.setAuthToken(bundle.token);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'auth', token: bundle.token }));
    }
    setAccount(bundle.account);
    setPositions(bundle.positions);
    setOrders(bundle.orders);
    setTrades(bundle.trades);
    pushToast(
      `${tApp.walletConnected}: ${bundle.account.address.slice(0, 6)}…${bundle.account.address.slice(-4)}`,
      'profit'
    );
  };

  const handleDisconnectWallet = () => {
    api.setAuthToken(null);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'auth:logout' }));
    }
    localStorage.removeItem('syntra_active_wallet');
    setAccount(null);
    setPositions([]);
    setOrders([]);
    setTrades([]);
    setWalletModalOpen(false);
  };

  const handleSubmitOrder = async (payload: {
    orderType: OrderType;
    side: Side;
    collateralUsd: number;
    leverage: number;
    limitPrice?: number;
    takeProfit?: number | null;
    stopLoss?: number | null;
  }) => {
    if (!account) return;
    setSubmittingOrder(true);
    try {
      if (payload.orderType === 'MARKET') {
        const res = await api.openPosition({
          walletAddress: account.address,
          symbol: selectedSymbol,
          side: payload.side,
          collateralUsd: payload.collateralUsd,
          leverage: payload.leverage,
          takeProfit: payload.takeProfit,
          stopLoss: payload.stopLoss,
        });
        setAccount(res.bundle.account);
        setPositions(res.bundle.positions);
        setOrders(res.bundle.orders);
        setTrades(res.bundle.trades);
        setPool(res.pool);
        setMarkets(res.markets);
        pushToast(
          `${tApp.openedPos} ${tEnums.side[payload.side]} ${selectedSymbol}-USD (${payload.leverage}x)`,
          payload.side === 'LONG' ? 'profit' : 'loss'
        );
      } else {
        const res = await api.placeLimitOrder({
          walletAddress: account.address,
          symbol: selectedSymbol,
          side: payload.side,
          collateralUsd: payload.collateralUsd,
          leverage: payload.leverage,
          limitPrice: payload.limitPrice || markets[selectedSymbol].markPrice,
          takeProfit: payload.takeProfit,
          stopLoss: payload.stopLoss,
        });
        setAccount(res.bundle.account);
        setPositions(res.bundle.positions);
        setOrders(res.bundle.orders);
        setTrades(res.bundle.trades);
        pushToast(
          `${tApp.placedLimit}: ${tEnums.side[payload.side]} ${selectedSymbol}`,
          'neutral'
        );
      }
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleClosePosition = async (positionId: string, ratio: number) => {
    if (!account) return;
    const res = await api.closePosition(account.address, positionId, ratio);
    setAccount(res.bundle.account);
    setPositions(res.bundle.positions);
    setOrders(res.bundle.orders);
    setTrades(res.bundle.trades);
    setPool(res.pool);
    setMarkets(res.markets);
    const pnl = res.record.realizedPnl;
    const syntReward = res.record.syntReward ?? 0;
    const syntNote = syntReward > 0 ? ` · +${syntReward.toFixed(2)} ${tApp.syntRebate}` : '';
    pushToast(
      `${tApp.closedPos} · ${tApp.realizedPnlLabel}: ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}${syntNote}`,
      pnl >= 0 ? 'profit' : 'loss'
    );
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!account) return;
    const res = await api.cancelLimitOrder(account.address, orderId);
    setAccount(res.bundle.account);
    setPositions(res.bundle.positions);
    setOrders(res.bundle.orders);
    setTrades(res.bundle.trades);
    pushToast(tApp.limitCancelled, 'neutral');
  };

  const handleUpdateTpSl = async (
    positionId: string,
    tp: number | null,
    sl: number | null
  ) => {
    if (!account) return;
    const res = await api.updateTpSl(account.address, positionId, tp, sl);
    setAccount(res.bundle.account);
    setPositions(res.bundle.positions);
    setOrders(res.bundle.orders);
    setTrades(res.bundle.trades);
    pushToast(tApp.tpslUpdated, 'neutral');
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-zinc-950">
      <TopNav
        activeView={activeView}
        onChangeView={setActiveView}
        account={account}
        onOpenWalletModal={() => setWalletModalOpen(true)}
        lang={lang}
        onChangeLang={handleChangeLang}
      />

      <div className="md:hidden flex items-center border-b border-zinc-200/80 bg-[#F8F9FB] px-2 overflow-x-auto">
        {(
          [
            { id: 'trade', label: tNav.trade },
            { id: 'pool', label: tNav.mobilePool },
            { id: 'staking', label: tNav.staking },
            { id: 'portfolio', label: tNav.portfolio },
            { id: 'protocol', label: tNav.protocol },
          ] as Array<{ id: AppView; label: string }>
        ).map((view) => (
          <button
            key={view.id}
            type="button"
            onClick={() => setActiveView(view.id)}
            className={`px-3 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 ${
              activeView === view.id
                ? 'border-zinc-950 text-zinc-950 font-semibold'
                : 'border-transparent text-zinc-500'
            }`}
          >
            {view.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {activeView === 'trade' && (
          <div className="flex-1 flex flex-col">
            <MarketStrip
              markets={markets}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={setSelectedSymbol}
              lang={lang}
            />

            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-9 flex flex-col min-w-0">
                <TradingChart
                  symbol={selectedSymbol}
                  ticker={markets[selectedSymbol]}
                  positions={positions}
                  lang={lang}
                  subscribePriceTick={subscribePriceTick}
                />
                <PositionsLedger
                  positions={positions}
                  orders={orders}
                  trades={trades}
                  recentLiquidations={recentLiquidations}
                  leaderboard={leaderboard}
                  connectedAddress={account?.address ?? null}
                  markets={markets}
                  lang={lang}
                  onClosePosition={handleClosePosition}
                  onCancelOrder={handleCancelOrder}
                  onUpdateTpSl={handleUpdateTpSl}
                  onInspectTx={(hash) => setInspectTxHash(hash)}
                />
              </div>

              <div className="lg:col-span-3">
                <OrderTicket
                  symbol={selectedSymbol}
                  ticker={markets[selectedSymbol]}
                  pool={pool}
                  account={account}
                  positions={positions}
                  lang={lang}
                  submitting={submittingOrder}
                  onOpenWalletModal={() => setWalletModalOpen(true)}
                  onSubmitOrder={handleSubmitOrder}
                />
              </div>
            </div>
          </div>
        )}

        {activeView === 'pool' && (
          <LiquidityPoolView
            pool={pool}
            markets={markets}
            account={account}
            lang={lang}
            onOpenWalletModal={() => setWalletModalOpen(true)}
            onStake={async (txHash, amt) => {
              if (!account) return;
              const res = await api.stakeLiquidity(account.address, txHash);
              setAccount(res.bundle.account);
              setTrades(res.bundle.trades);
              setPool(res.pool);
              pushToast(
                tApp.stakedLp.replace('{amount}', amt.toLocaleString()),
                'profit'
              );
            }}
            onUnstake={async (slp) => {
              if (!account) return;
              const res = await api.unstakeLiquidity(account.address, slp);
              setAccount(res.bundle.account);
              setTrades(res.bundle.trades);
              setPool(res.pool);
              pushToast(tApp.redeemedLp.replace('{slp}', slp.toFixed(2)), 'neutral');
            }}
          />
        )}

        {activeView === 'staking' && (
          <StakingView
            staking={staking}
            account={account}
            trades={trades}
            lang={lang}
            onOpenWalletModal={() => setWalletModalOpen(true)}
            onInspectTx={(hash) => setInspectTxHash(hash)}
            onStakeSynt={async (amt) => {
              if (!account) return;
              const res = await api.stakeSynt(account.address, amt);
              setAccount(res.bundle.account);
              setTrades(res.bundle.trades);
              setStaking(res.staking);
              pushToast(tApp.stakedSynt.replace('{amount}', amt.toFixed(2)), 'profit');
            }}
            onUnstakeSynt={async (amt) => {
              if (!account) return;
              const res = await api.unstakeSynt(account.address, amt);
              setAccount(res.bundle.account);
              setTrades(res.bundle.trades);
              setStaking(res.staking);
              pushToast(tApp.unstakedSynt.replace('{amount}', amt.toFixed(2)), 'neutral');
            }}
            onClaimYield={async () => {
              if (!account) return;
              const res = await api.claimStakingYield(account.address);
              setAccount(res.bundle.account);
              setTrades(res.bundle.trades);
              setStaking(res.staking);
              pushToast(
                tApp.claimedYield.replace('{amount}', `$${res.claimedUsd.toFixed(2)}`),
                'profit'
              );
            }}
          />
        )}

        {activeView === 'portfolio' && (
          <PortfolioView
            account={account}
            positions={positions}
            trades={trades}
            lang={lang}
            onOpenWalletModal={() => setWalletModalOpen(true)}
            onInspectTx={(hash) => setInspectTxHash(hash)}
          />
        )}

        {activeView === 'protocol' && (
          <ProtocolView risk={risk} pool={pool} lang={lang} />
        )}
      </main>

      <footer className="border-t border-zinc-200/80 bg-[#F8F9FB] px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-4 text-[11px] text-zinc-500">
        <div>{tApp.footerText}</div>
        <div className="flex items-center gap-4">
          <span className="font-mono tabular-nums">
            {tApp.blockLabel} #{risk.lastBlockNumber.toLocaleString()}
          </span>
        </div>
      </footer>

      {toasts.length > 0 && (
        <div className="fixed bottom-5 right-5 z-40 flex flex-col gap-2 max-w-sm">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`px-4 py-2.5 rounded-md border bg-white text-xs font-medium shadow-lg ${
                toast.tone === 'profit'
                  ? 'border-emerald-200 text-emerald-700'
                  : toast.tone === 'loss'
                    ? 'border-red-200 text-red-700'
                    : 'border-zinc-200 text-zinc-950'
              }`}
            >
              {toast.text}
            </div>
          ))}
        </div>
      )}

      <WalletModal
        isOpen={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        account={account}
        lang={lang}
        onConnect={handleConnectWallet}
        onRefresh={async () => {
          if (!account) return;
          const bundle = await api.refreshBalances(account.address);
          setAccount(bundle.account);
          setPositions(bundle.positions);
          setOrders(bundle.orders);
          setTrades(bundle.trades);
        }}
        onDisconnect={handleDisconnectWallet}
        onDeposit={async (txHash) => {
          if (!account) return;
          const res = await api.depositToVault(account.address, txHash);
          setAccount(res.account);
          setTrades(res.trades);
          pushToast(tApp.depositVerified, 'profit');
        }}
        onWithdraw={async (amt) => {
          if (!account) return;
          const res = await api.withdrawFromVault(account.address, amt);
          setAccount(res.account);
          setTrades(res.trades);
          pushToast(
            tApp.withdrewVault.replace('{amount}', `$${amt.toLocaleString()}`),
            'neutral'
          );
        }}
      />

      <TxReceiptModal
        txHash={inspectTxHash}
        lang={lang}
        onClose={() => setInspectTxHash(null)}
      />
    </div>
  );
}
