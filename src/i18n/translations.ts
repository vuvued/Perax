import { Language, Side, TradeAction } from '../types/syntra';

export interface TranslationSchema {
  nav: {
    trade: string;
    pool: string;
    staking: string;
    portfolio: string;
    protocol: string;
    connectWallet: string;
    mobilePool: string;
  };
  market: {
    markPrice: string;
    indexPrice: string;
    change24h: string;
    highLow24h: string;
    volume24h: string;
    funding8h: string;
    openInterest: string;
    longOi: string;
    shortOi: string;
  };
  chart: {
    live: string;
    price: string;
    line: string;
    candles: string;
    loadingHistory: string;
    zoomOut: string;
    zoomIn: string;
    fitFullChart: string;
    fit: string;
    syncingPrefix: string;
    syncingSuffix: string;
  };
  order: {
    long: string;
    short: string;
    market: string;
    limit: string;
    limitPrice: string;
    mid: string;
    collateral: string;
    available: string;
    addUsdc: string;
    leverage: string;
    tpSl: string;
    takeProfit: string;
    stopLoss: string;
    positionSize: string;
    entryPrice: string;
    estLiqPrice: string;
    tradingFee: string;
    poolCapacity: string;
    noLpTvl: string;
    openLong: string;
    openShort: string;
    placeLimitLong: string;
    placeLimitShort: string;
    connectToTrade: string;
    insufficientMargin: string;
    signingTx: string;
    minCollateralErr: string;
    invalidLimitErr: string;
    accountMargin: string;
    accountEquity: string;
    marginUsed: string;
    freeCollateral: string;
    unrealizedPnl: string;
    accountLeverage: string;
  };
  ledger: {
    positions: string;
    openOrders: string;
    tradeHistory: string;
    liquidationsRisk: string;
    leaderboard: string;
    asset: string;
    side: string;
    size: string;
    collateral: string;
    entryMark: string;
    liqPrice: string;
    pnlRoe: string;
    tpSl: string;
    actions: string;
    close50: string;
    close: string;
    cancel: string;
    noPositions: string;
    noOrders: string;
    noHistory: string;
    noLiquidations: string;
    noTraders: string;
    limitPrice: string;
    txHash: string;
    time: string;
    type: string;
    price: string;
    fee: string;
    realizedPnl: string;
    rank: string;
    trader: string;
    volume: string;
    winRate: string;
    trades: string;
    openPos: string;
    netPnl: string;
    youTag: string;
    editTpSlTitle: string;
    takeProfitUsd: string;
    stopLossUsd: string;
    optional: string;
    saveTriggers: string;
  };
  wallet: {
    title: string;
    connectedTitle: string;
    subtitle: string;
    connectMetaMask: string;
    waitingSignature: string;
    gaslessHint: string;
    switchHyperEvm: string;
    disconnect: string;
    copyAddress: string;
    syncBalancesTitle: string;
    walletBalance: string;
    hypeGas: string;
    vaultMargin: string;
    slpBalance: string;
    availSynt: string;
    stakedSynt: string;
    depositTab: string;
    withdrawTab: string;
    amountUsdc: string;
    max: string;
    depositNote: string;
    withdrawNote: string;
    depositBtn: string;
    withdrawBtn: string;
    retryVerifyBtn: string;
    processing: string;
    invalidAmountErr: string;
    verifiedSignMsg: string;
    switchedHyperEvmMsg: string;
    syncedBalancesMsg: string;
    confirmWalletTransfer: string;
    verifyingReceipt: string;
    verifiedDepositMsg: string;
    withdrewMsg: string;
  };
  pool: {
    title: string;
    subtitle: string;
    contractLabel: string;
    tvl: string;
    available: string;
    reservedOi: string;
    utilization: string;
    slpPrice: string;
    apr: string;
    fees24h: string;
    insuranceFund: string;
    stakeUsdc: string;
    unstakeSlp: string;
    depositAmountLabel: string;
    redeemAmountLabel: string;
    bal: string;
    max: string;
    estSlpMinted: string;
    estUsdcReturned: string;
    yieldSource: string;
    yieldSourceVal: string;
    connectWallet: string;
    confirmingHyperEvm: string;
    stakeBtn: string;
    unstakeBtn: string;
    oiSkew: string;
    maxCap: string;
    market: string;
    longOi: string;
    shortOi: string;
    netSkew: string;
    oiCap: string;
    invalidAmountErr: string;
    minStakeErr: string;
    retryVerifyBtn: string;
    confirmWalletTransfer: string;
    verifyingReceipt: string;
    depositedMsg: string;
    redeemedMsg: string;
  };
  staking: {
    title: string;
    subtitle: string;
    vaultLabel: string;
    availSynt: string;
    earnedFromLosses: string;
    stakedSynt: string;
    lossBoost: string;
    claimableYield: string;
    claiming: string;
    claimBtn: string;
    protocolPool: string;
    apr: string;
    paid: string;
    stakeSynt: string;
    unstakeSynt: string;
    amountToStake: string;
    amountToUnstake: string;
    bal: string;
    max: string;
    projectedBoost: string;
    lossUnit: string;
    baseRate: string;
    perLossUsd: string;
    revenueShare: string;
    ofLiqFees: string;
    globalMinted: string;
    activeStakers: string;
    connectWallet: string;
    confirmingLedger: string;
    tiersTitle: string;
    tiersSubtitle: string;
    tierCol: string;
    minStakeCol: string;
    multiplierCol: string;
    rebateCol: string;
    activeTag: string;
    ledgerTitle: string;
    records: string;
    connectLedgerPrompt: string;
    emptyLedger: string;
    timeCol: string;
    eventCol: string;
    assetCol: string;
    pnlAmtCol: string;
    rewardCol: string;
    receiptCol: string;
    invalidAmountErr: string;
    stakedSuccess: string;
    unstakedSuccess: string;
    claimedSuccess: string;
    tiers: [string, string, string, string];
  };
  portfolio: {
    title: string;
    subtitle: string;
    connectWallet: string;
    realizedPnl: string;
    unrealizedPnl: string;
    totalVolume: string;
    feesPaid: string;
    winRate: string;
    exportCsv: string;
    ledgerTitle: string;
    records: string;
    emptyLedger: string;
    timestamp: string;
    action: string;
    asset: string;
    side: string;
    price: string;
    notional: string;
    fee: string;
    realizedPnlCol: string;
    receiptCol: string;
  };
  protocol: {
    title: string;
    subtitle: string;
    oracleHealth: string;
    oracleFeedSource: string;
    settlementChain: string;
    latestBlock: string;
    activePositions: string;
    riskGuardrails: string;
    maxLeverage: string;
    tradingFee: string;
    tradingFeeVal: string;
    utilCap: string;
    insuranceReserve: string;
    smartContracts: string;
    copyCode: string;
    copied: string;
    contractSummaries: Record<string, string>;
  };
  receipt: {
    title: string;
    fetching: string;
    status: string;
    settlement: string;
    onchainLabel: string;
    engineLabel: string;
    txHash: string;
    networkBlock: string;
    contract: string;
    method: string;
    from: string;
    gasUsed: string;
    timestamp: string;
  };
  app: {
    footerText: string;
    blockLabel: string;
    walletConnected: string;
    openedPos: string;
    placedLimit: string;
    closedPos: string;
    realizedPnlLabel: string;
    syntRebate: string;
    limitCancelled: string;
    tpslUpdated: string;
    stakedLp: string;
    redeemedLp: string;
    stakedSynt: string;
    unstakedSynt: string;
    claimedYield: string;
    depositVerified: string;
    withdrewVault: string;
    sessionExpired: string;
  };
  enums: {
    side: Record<Side | 'NEUTRAL', string>;
    action: Record<TradeAction, string>;
  };
}

export const TRANSLATIONS: Record<Language, TranslationSchema> = {
  en: {
    nav: {
      trade: 'Trade',
      pool: 'Liquidity Pool',
      staking: 'Staking',
      portfolio: 'Portfolio',
      protocol: 'Protocol',
      connectWallet: 'Connect Wallet',
      mobilePool: 'Pool',
    },
    market: {
      markPrice: 'Mark Price',
      indexPrice: 'Index Price',
      change24h: '24h Change',
      highLow24h: '24h High / Low',
      volume24h: '24h Volume',
      funding8h: '8h Funding',
      openInterest: 'Open Interest',
      longOi: 'Long OI',
      shortOi: 'Short OI',
    },
    chart: {
      live: 'Live',
      price: 'Price',
      line: 'Line',
      candles: 'Candles',
      loadingHistory: '· Loading history…',
      zoomOut: 'Zoom out',
      zoomIn: 'Zoom in',
      fitFullChart: 'Fit full chart',
      fit: 'Fit',
      syncingPrefix: 'Syncing',
      syncingSuffix: 'feed…',
    },
    order: {
      long: 'Long',
      short: 'Short',
      market: 'Market',
      limit: 'Limit',
      limitPrice: 'Limit Price (USD)',
      mid: 'Mid',
      collateral: 'Margin Collateral',
      available: 'Avail',
      addUsdc: '+ Deposit USDC',
      leverage: 'Leverage',
      tpSl: 'TP / SL Triggers',
      takeProfit: 'Take Profit',
      stopLoss: 'Stop Loss',
      positionSize: 'Position Size',
      entryPrice: 'Est. Entry Price',
      estLiqPrice: 'Est. Liq. Price',
      tradingFee: 'Trading Fee (1%)',
      poolCapacity: 'Pool Utilization',
      noLpTvl: 'No LP TVL ($0)',
      openLong: 'Open Long',
      openShort: 'Open Short',
      placeLimitLong: 'Place Limit Long',
      placeLimitShort: 'Place Limit Short',
      connectToTrade: 'Connect Wallet to Trade',
      insufficientMargin: 'Insufficient Vault USDC',
      signingTx: 'Signing HyperEVM Tx…',
      minCollateralErr: 'Minimum collateral is 10 USDC.',
      invalidLimitErr: 'Enter a valid Limit Price.',
      accountMargin: 'Account Margin Summary',
      accountEquity: 'Account Equity',
      marginUsed: 'Margin Used',
      freeCollateral: 'Free Collateral',
      unrealizedPnl: 'Unrealized PnL',
      accountLeverage: 'Account Leverage',
    },
    ledger: {
      positions: 'Positions',
      openOrders: 'Open Orders',
      tradeHistory: 'Trade History',
      liquidationsRisk: 'Liquidations & Risk',
      leaderboard: 'Leaderboard',
      asset: 'Market',
      side: 'Side',
      size: 'Size',
      collateral: 'Margin',
      entryMark: 'Entry / Mark',
      liqPrice: 'Liq. Price',
      pnlRoe: 'Unrealized PnL',
      tpSl: 'TP / SL',
      actions: 'Actions',
      close50: '50%',
      close: 'Close',
      cancel: 'Cancel',
      noPositions: 'No active positions. Open a Long or Short position on BTC, ETH, or SOL.',
      noOrders: 'No pending limit orders.',
      noHistory: 'No executed trades or vault transfers yet.',
      noLiquidations: 'No protocol liquidations recorded in this session.',
      noTraders: 'No verified traders connected yet. Connect a Web3 wallet to participate.',
      limitPrice: 'Limit Price',
      txHash: 'Tx Receipt',
      time: 'Time',
      type: 'Action',
      price: 'Exec Price',
      fee: 'Fee',
      realizedPnl: 'Realized PnL',
      rank: 'Rank',
      trader: 'Trader',
      volume: 'Volume',
      winRate: 'Win Rate',
      trades: 'Trades',
      openPos: 'Open Pos',
      netPnl: 'Net PnL',
      youTag: '· You',
      editTpSlTitle: 'Update TP / SL',
      takeProfitUsd: 'Take Profit (USD)',
      stopLossUsd: 'Stop Loss (USD)',
      optional: 'Optional',
      saveTriggers: 'Save Triggers',
    },
    wallet: {
      title: 'Connect Wallet',
      connectedTitle: 'Account & Margin Vault',
      subtitle: 'HyperEVM Mainnet',
      connectMetaMask: 'Browser Wallet',
      waitingSignature: 'Confirm signature in wallet…',
      gaslessHint: 'Gasless sign-in · MetaMask, Rabby & EIP-1193',
      switchHyperEvm: 'HyperEVM (999)',
      disconnect: 'Disconnect',
      copyAddress: 'Copy address',
      syncBalancesTitle: 'Sync HyperEVM RPC balances',
      walletBalance: 'On-Chain USDC',
      hypeGas: 'HYPE Gas',
      vaultMargin: 'Margin Vault USDC',
      slpBalance: 'Staked SLP',
      availSynt: 'Available PER',
      stakedSynt: 'Staked PER',
      depositTab: 'Deposit USDC',
      withdrawTab: 'Withdraw',
      amountUsdc: 'Amount (USDC)',
      max: 'MAX',
      depositNote: 'Executes on-chain HyperEVM ERC-20 USDC deposit into your Margin Vault (min 0.01 USDC).',
      withdrawNote: 'Deducts free Margin Vault USDC and queues settlement back to your connected HyperEVM wallet (min 0.01 USDC).',
      depositBtn: 'Transfer USDC to Margin Vault',
      withdrawBtn: 'Withdraw USDC from Vault',
      retryVerifyBtn: 'Retry Verify Pending Tx',
      processing: 'Processing…',
      invalidAmountErr: 'Enter a valid USDC amount (minimum 0.01 USDC).',
      verifiedSignMsg: 'Verified EIP-191 signature & synced HyperEVM Mainnet balances.',
      switchedHyperEvmMsg: 'Connected to HyperEVM Mainnet (Chain 999).',
      syncedBalancesMsg: 'Synced live HyperEVM USDC & HYPE balances.',
      confirmWalletTransfer: 'Confirm USDC transfer in your Web3 wallet…',
      verifyingReceipt: 'Verifying HyperEVM transaction receipt…',
      verifiedDepositMsg: 'Verified on-chain deposit',
      withdrewMsg: 'Withdrew {amount} from Margin Vault.',
    },
    pool: {
      title: 'perax.trade Liquidity Pool (SLP)',
      subtitle: 'Counterparty USDC pool backing BTC, ETH, and SOL synthetic perpetuals on HyperEVM.',
      contractLabel: 'HyperEVM Pool Contract',
      tvl: 'Total Value Locked',
      available: 'Available Liquidity',
      reservedOi: 'Reserved OI',
      utilization: 'Utilization Rate',
      slpPrice: 'SLP Token Price',
      apr: 'Estimated APR',
      fees24h: 'Cumulative Fees',
      insuranceFund: 'Insurance Fund',
      stakeUsdc: 'Mint SLP (Deposit USDC)',
      unstakeSlp: 'Redeem SLP (Withdraw USDC)',
      depositAmountLabel: 'Deposit Amount (Wallet USDC)',
      redeemAmountLabel: 'Redeem Amount (SLP)',
      bal: 'Bal',
      max: 'MAX',
      estSlpMinted: 'Estimated SLP Minted',
      estUsdcReturned: 'Estimated USDC Returned',
      yieldSource: 'LP Yield Source',
      yieldSourceVal: 'Counterparty PnL & Liquidation Surplus',
      connectWallet: 'Connect Wallet',
      confirmingHyperEvm: 'Confirming on HyperEVM…',
      stakeBtn: 'Deposit USDC to Pool',
      unstakeBtn: 'Withdraw USDC from Pool',
      oiSkew: 'Open Interest & Pool Exposure',
      maxCap: 'Max Cap',
      market: 'Market',
      longOi: 'Long OI',
      shortOi: 'Short OI',
      netSkew: 'Net Skew',
      oiCap: 'OI Cap',
      invalidAmountErr: 'Enter a valid amount.',
      minStakeErr: 'Minimum LP deposit is 10 USDC.',
      retryVerifyBtn: 'Retry Verify Pending Tx',
      confirmWalletTransfer: 'Confirm USDC transfer in your Web3 wallet…',
      verifyingReceipt: 'Verifying HyperEVM transaction receipt…',
      depositedMsg: 'Deposited {amount} into SLP Pool',
      redeemedMsg: 'Redeemed {slp} SLP for {usdc} Margin Vault USDC.',
    },
    staking: {
      title: 'PER Staking & Loss Mining',
      subtitle:
        'Every losing trade automatically mints PER project tokens (Loss-to-Earn). Stake PER to earn 50% of protocol liquidation fees in USDC and boost your loss-rebate multiplier up to 2.00x.',
      vaultLabel: 'HyperEVM Staking Vault',
      availSynt: 'Available PER',
      earnedFromLosses: 'Earned from Losses',
      stakedSynt: 'Staked PER',
      lossBoost: 'Loss Boost',
      claimableYield: 'Claimable USDC Yield',
      claiming: 'Claiming…',
      claimBtn: 'Claim USDC to Vault',
      protocolPool: 'Protocol Staking Pool',
      apr: 'APR',
      paid: 'Paid',
      stakeSynt: 'Stake PER',
      unstakeSynt: 'Unstake PER',
      amountToStake: 'Amount to Stake (PER)',
      amountToUnstake: 'Amount to Unstake (PER)',
      bal: 'Bal',
      max: 'MAX',
      projectedBoost: 'Projected Loss-Mining Boost',
      lossUnit: 'loss',
      baseRate: 'Base Loss-to-Earn Rate',
      perLossUsd: 'PER per $1.00 Loss',
      revenueShare: 'Staking Revenue Share',
      ofLiqFees: 'of Liquidation Fees (USDC)',
      globalMinted: 'Global Loss Rebates Minted',
      activeStakers: 'Active Stakers',
      connectWallet: 'Connect Wallet',
      confirmingLedger: 'Confirming on Ledger…',
      tiersTitle: 'Loss-Mining Staking Tiers',
      tiersSubtitle: 'Realized losses auto-mint PER on close or liquidation',
      tierCol: 'Tier',
      minStakeCol: 'Min Staked PER',
      multiplierCol: 'Multiplier',
      rebateCol: 'Rebate per $1 Loss',
      activeTag: '· Active',
      ledgerTitle: 'Loss-Mining Rebates & Staking Ledger',
      records: 'records',
      connectLedgerPrompt: 'Connect your Web3 wallet to view PER loss rebates and staking activity.',
      emptyLedger:
        'No PER loss rebates or staking events yet. Any losing trade automatically credits PER here.',
      timeCol: 'Time',
      eventCol: 'Event',
      assetCol: 'Asset',
      pnlAmtCol: 'Realized PnL / Amt',
      rewardCol: 'PER Reward',
      receiptCol: 'Receipt',
      invalidAmountErr: 'Enter a valid PER amount.',
      stakedSuccess: 'Staked {amount} PER into Staking Vault.',
      unstakedSuccess: 'Unstaked {amount} PER to Available Balance.',
      claimedSuccess: 'Claimed staking USDC yield into your Margin Vault.',
      tiers: ['Base Trader', 'Tier I · Bronze', 'Tier II · Silver', 'Tier III · Obsidian'],
    },
    portfolio: {
      title: 'Portfolio & Settlement Ledger',
      subtitle: 'Real-time equity analytics, realized PnL, and verifiable HyperEVM transaction history.',
      connectWallet: 'Connect Wallet',
      realizedPnl: 'Realized PnL',
      unrealizedPnl: 'Unrealized PnL',
      totalVolume: 'Total Volume',
      feesPaid: 'Total Fees Paid',
      winRate: 'Win Rate',
      exportCsv: 'Export CSV',
      ledgerTitle: 'On-Chain Verified Ledger',
      records: 'records',
      emptyLedger: 'No transactions recorded yet.',
      timestamp: 'Timestamp',
      action: 'Action',
      asset: 'Asset',
      side: 'Side',
      price: 'Price',
      notional: 'Notional',
      fee: 'Fee',
      realizedPnlCol: 'Realized PnL',
      receiptCol: 'HyperEVM Receipt',
    },
    protocol: {
      title: 'Protocol Architecture & Risk Engine',
      subtitle: 'Live Oracle synchronization, HyperEVM smart contracts, and backend risk guardrails.',
      oracleHealth: 'Oracle & Backend Engine',
      oracleFeedSource: 'Oracle Feed Source',
      settlementChain: 'Settlement Chain',
      latestBlock: 'Latest Synced Block',
      activePositions: 'Active Global Positions',
      riskGuardrails: 'Liquidity & Margin Guardrails',
      maxLeverage: 'Max Leverage (BTC / ETH / SOL)',
      tradingFee: 'Trading Fee',
      tradingFeeVal: '1% Margin Fee',
      utilCap: 'Pool Utilization Cap',
      insuranceReserve: 'Insurance Fund Reserve',
      smartContracts: 'HyperEVM Smart Contracts',
      copyCode: 'Copy Solidity',
      copied: 'Copied',
      contractSummaries: {
        vault:
          'Manages native HyperEVM USDC margin deposits, leveraged Long/Short positions, and deterministic liquidations.',
        oracle:
          'Aggregates real-time BTC, ETH, and SOL spot/mark prices from HyperEVM precompiles and off-chain signed feeds with staleness protection.',
        pool:
          'Counterparty USDC liquidity vault (SLP) with utilization caps, fee accrual to LPs, and automated insurance fund protection.',
        staking:
          'Mints PER project tokens on realized trading losses (Loss-to-Earn) and distributes 50% of protocol liquidation penalties in USDC to PER stakers with tier multipliers.',
      },
    },
    receipt: {
      title: 'HyperEVM On-Chain Receipt',
      fetching: 'Fetching receipt…',
      status: 'Status',
      settlement: 'Settlement',
      onchainLabel: 'HyperEVM Mainnet ERC-20',
      engineLabel: 'perax.trade Engine Ledger',
      txHash: 'Transaction Hash',
      networkBlock: 'Network / Block',
      contract: 'Contract',
      method: 'Method',
      from: 'From',
      gasUsed: 'Gas Used',
      timestamp: 'Timestamp',
    },
    app: {
      footerText: 'perax.trade · Decentralized Synthetic Perpetuals on HyperEVM',
      blockLabel: 'Block',
      walletConnected: 'Wallet connected',
      openedPos: 'Opened',
      placedLimit: 'Limit order placed',
      closedPos: 'Closed position',
      realizedPnlLabel: 'Realized PnL',
      syntRebate: 'PER Rebate',
      limitCancelled: 'Limit order cancelled',
      tpslUpdated: 'TP/SL triggers updated',
      stakedLp: 'Staked {amount} USDC to SLP',
      redeemedLp: 'Redeemed {slp} SLP',
      stakedSynt: 'Staked {amount} PER',
      unstakedSynt: 'Unstaked {amount} PER',
      claimedYield: 'Claimed {amount} USDC Staking Yield',
      depositVerified: 'Verified HyperEVM USDC deposit to Margin Vault',
      withdrewVault: 'Withdrew {amount} from Vault',
      sessionExpired: 'Session expired. Please reconnect your wallet.',
    },
    enums: {
      side: {
        LONG: 'LONG',
        SHORT: 'SHORT',
        NEUTRAL: 'NEUTRAL',
      },
      action: {
        OPEN: 'OPEN',
        CLOSE: 'CLOSE',
        PARTIAL_CLOSE: 'PARTIAL_CLOSE',
        LIQUIDATION: 'LIQUIDATION',
        LIMIT_FILL: 'LIMIT_FILL',
        DEPOSIT: 'DEPOSIT',
        WITHDRAW: 'WITHDRAW',
        LP_STAKE: 'LP_STAKE',
        LP_UNSTAKE: 'LP_UNSTAKE',
        SYNT_STAKE: 'PER_STAKE',
        SYNT_UNSTAKE: 'PER_UNSTAKE',
        STAKING_CLAIM: 'STAKING_CLAIM',
        TREASURY_CLAIM: 'TREASURY_CLAIM',
      },
    },
  },
  zh: {
    nav: {
      trade: '合约交易',
      pool: '流动性池',
      staking: '质押挖矿',
      portfolio: '资产账本',
      protocol: '协议架构',
      connectWallet: '连接钱包',
      mobilePool: '资金池',
    },
    market: {
      markPrice: '标记价格',
      indexPrice: '指数价格',
      change24h: '24小时涨跌',
      highLow24h: '24小时最高 / 最低',
      volume24h: '24小时成交额',
      funding8h: '8小时资金费率',
      openInterest: '未平仓合约',
      longOi: '多头持仓',
      shortOi: '空头持仓',
    },
    chart: {
      live: '实时',
      price: '价格',
      line: '折线',
      candles: 'K线',
      loadingHistory: '· 正在加载历史数据…',
      zoomOut: '缩小',
      zoomIn: '放大',
      fitFullChart: '自适应全图',
      fit: '自适应',
      syncingPrefix: '正在同步',
      syncingSuffix: '实时行情…',
    },
    order: {
      long: '做多',
      short: '做空',
      market: '市价委托',
      limit: '限价委托',
      limitPrice: '限价价格 (USD)',
      mid: '中间价',
      collateral: '保证金抵押',
      available: '可用',
      addUsdc: '+ 充值 USDC',
      leverage: '杠杆倍数',
      tpSl: '止盈 / 止损设置',
      takeProfit: '止盈价格',
      stopLoss: '止损价格',
      positionSize: '仓位规模',
      entryPrice: '预估开仓价',
      estLiqPrice: '预估强平价',
      tradingFee: '交易手续费 (1%)',
      poolCapacity: '资金池利用率',
      noLpTvl: '暂无流动性 ($0)',
      openLong: '市价做多',
      openShort: '市价做空',
      placeLimitLong: '限价做多',
      placeLimitShort: '限价做空',
      connectToTrade: '连接钱包以交易',
      insufficientMargin: '金库 USDC 余额不足',
      signingTx: '正在提交 HyperEVM 交易…',
      minCollateralErr: '最低保证金为 10 USDC。',
      invalidLimitErr: '请输入有效的限价价格。',
      accountMargin: '账户保证金概览',
      accountEquity: '账户净值',
      marginUsed: '已用保证金',
      freeCollateral: '可用保证金',
      unrealizedPnl: '未实现盈亏',
      accountLeverage: '账户实际杠杆',
    },
    ledger: {
      positions: '当前持仓',
      openOrders: '当前委托',
      tradeHistory: '历史成交',
      liquidationsRisk: '强平与风控',
      leaderboard: '收益排行榜',
      asset: '交易对',
      side: '方向',
      size: '仓位价值',
      collateral: '保证金',
      entryMark: '开仓价 / 标记价',
      liqPrice: '强平价',
      pnlRoe: '未实现盈亏',
      tpSl: '止盈 / 止损',
      actions: '操作',
      close50: '平仓50%',
      close: '全部平仓',
      cancel: '撤单',
      noPositions: '暂无活跃持仓。可在 BTC、ETH 或 SOL 上开立多单或空单。',
      noOrders: '暂无挂单中的限价委托。',
      noHistory: '暂无成交记录或金库划转记录。',
      noLiquidations: '当前会话暂无协议强平记录。',
      noTraders: '暂无已验证交易者。连接 Web3 钱包即可参与排行。',
      limitPrice: '委托价格',
      txHash: '交易凭证',
      time: '时间',
      type: '类型',
      price: '成交价',
      fee: '手续费',
      realizedPnl: '已实现盈亏',
      rank: '排名',
      trader: '交易者',
      volume: '成交量',
      winRate: '胜率',
      trades: '成交笔数',
      openPos: '持仓数',
      netPnl: '净盈亏',
      youTag: '· 本人',
      editTpSlTitle: '修改止盈 / 止损',
      takeProfitUsd: '止盈价格 (USD)',
      stopLossUsd: '止损价格 (USD)',
      optional: '选填',
      saveTriggers: '保存设置',
    },
    wallet: {
      title: '连接钱包',
      connectedTitle: '账户与保证金金库',
      subtitle: 'HyperEVM 主网',
      connectMetaMask: '浏览器钱包',
      waitingSignature: '请在钱包中确认签名…',
      gaslessHint: '免费签名登录 · 支持 MetaMask / Rabby',
      switchHyperEvm: 'HyperEVM (999)',
      disconnect: '断开连接',
      copyAddress: '复制地址',
      syncBalancesTitle: '同步 HyperEVM RPC 余额',
      walletBalance: '链上 USDC',
      hypeGas: 'HYPE Gas',
      vaultMargin: '保证金金库 USDC',
      slpBalance: '已质押 SLP',
      availSynt: '可用 PER',
      stakedSynt: '已质押 PER',
      depositTab: '充值 USDC',
      withdrawTab: '提现',
      amountUsdc: '数量 (USDC)',
      max: '全部',
      depositNote: '在 HyperEVM 上执行链上 ERC-20 USDC 转账并存入您的保证金金库（最低 0.01 USDC）。',
      withdrawNote: '从可用保证金金库扣减余额，并加入向您当前已连接 HyperEVM 钱包的结算队列（最低 0.01 USDC）。',
      depositBtn: '充值 USDC 至保证金金库',
      withdrawBtn: '从金库提现 USDC',
      retryVerifyBtn: '重新校验待确认交易',
      processing: '处理中…',
      invalidAmountErr: '请输入有效的 USDC 数量（最低 0.01 USDC）。',
      verifiedSignMsg: '已完成 EIP-191 签名验证并同步 HyperEVM 主网余额。',
      switchedHyperEvmMsg: '已连接至 HyperEVM 主网 (Chain 999)。',
      syncedBalancesMsg: '已同步最新 HyperEVM USDC 与 HYPE 余额。',
      confirmWalletTransfer: '请在您的 Web3 钱包中确认 USDC 转账…',
      verifyingReceipt: '正在校验 HyperEVM 链上交易回执…',
      verifiedDepositMsg: '已完成链上充值验证',
      withdrewMsg: '已从保证金金库提取 {amount}。',
    },
    pool: {
      title: 'perax.trade 流动性池 (SLP)',
      subtitle: '在 HyperEVM 上为 BTC、ETH 与 SOL 合成永续合约提供对手盘流动性的 USDC 金库。',
      contractLabel: 'HyperEVM 资金池合约',
      tvl: '总锁仓量 (TVL)',
      available: '可用流动性',
      reservedOi: '已占用未平仓额',
      utilization: '资金利用率',
      slpPrice: 'SLP 代币净值',
      apr: '预估年化收益 (APR)',
      fees24h: '累计手续费',
      insuranceFund: '风险保障基金',
      stakeUsdc: '铸造 SLP (存入 USDC)',
      unstakeSlp: '赎回 SLP (提取 USDC)',
      depositAmountLabel: '存入数量 (钱包 USDC)',
      redeemAmountLabel: '赎回数量 (SLP)',
      bal: '余额',
      max: '全部',
      estSlpMinted: '预计获得 SLP',
      estUsdcReturned: '预计返还 USDC',
      yieldSource: 'LP 收益来源',
      yieldSourceVal: '交易对手盘盈亏与强平盈余',
      connectWallet: '连接钱包',
      confirmingHyperEvm: '正在 HyperEVM 链上确认…',
      stakeBtn: '存入 USDC 至资金池',
      unstakeBtn: '从资金池提取 USDC',
      oiSkew: '未平仓头寸与风险敞口',
      maxCap: '上限',
      market: '市场',
      longOi: '多头持仓',
      shortOi: '空头持仓',
      netSkew: '净头寸偏斜',
      oiCap: '持仓上限',
      invalidAmountErr: '请输入有效数量。',
      minStakeErr: 'LP 池最低存入金额为 10 USDC。',
      retryVerifyBtn: '重新校验待确认交易',
      confirmWalletTransfer: '请在您的 Web3 钱包中确认 USDC 转账…',
      verifyingReceipt: '正在校验 HyperEVM 链上交易回执…',
      depositedMsg: '已存入 {amount} 至 SLP 资金池',
      redeemedMsg: '已赎回 {slp} SLP，获得 {usdc} 至保证金金库。',
    },
    staking: {
      title: 'PER 质押与亏损挖矿',
      subtitle:
        '每笔亏损平仓或强平都会自动铸造项目代币 PER（亏损即挖矿）。质押 PER 可瓜分 50% 的协议强平手续费（以 USDC 发放），并将亏损返佣倍率最高提升至 2.00x。',
      vaultLabel: 'HyperEVM 质押金库',
      availSynt: '可用 PER',
      earnedFromLosses: '亏损挖矿累计获得',
      stakedSynt: '已质押 PER',
      lossBoost: '亏损返佣倍率',
      claimableYield: '可领取 USDC 收益',
      claiming: '领取中…',
      claimBtn: '领取 USDC 至金库',
      protocolPool: '全网质押总量',
      apr: '年化收益',
      paid: '已发放',
      stakeSynt: '质押 PER',
      unstakeSynt: '解押 PER',
      amountToStake: '质押数量 (PER)',
      amountToUnstake: '解押数量 (PER)',
      bal: '余额',
      max: '全部',
      projectedBoost: '预计亏损挖矿倍率',
      lossUnit: '亏损',
      baseRate: '基础亏损返佣比例',
      perLossUsd: 'PER / 每 $1.00 亏损',
      revenueShare: '质押收益分成',
      ofLiqFees: '协议强平手续费 (USDC)',
      globalMinted: '全网已铸造亏损返佣',
      activeStakers: '活跃质押地址数',
      connectWallet: '连接钱包',
      confirmingLedger: '正在账本确认…',
      tiersTitle: '亏损挖矿质押等级',
      tiersSubtitle: '平仓或强平产生已实现亏损时自动铸造 PER',
      tierCol: '等级',
      minStakeCol: '最低质押 PER',
      multiplierCol: '返佣倍率',
      rebateCol: '每 $1 亏损返佣',
      activeTag: '· 当前等级',
      ledgerTitle: '亏损返佣与质押明细账本',
      records: '条记录',
      connectLedgerPrompt: '请连接您的 Web3 钱包以查看 PER 亏损返佣与质押记录。',
      emptyLedger: '暂无 PER 亏损返佣或质押记录。任何产生亏损的平仓都会自动向此发放 PER。',
      timeCol: '时间',
      eventCol: '事件',
      assetCol: '资产',
      pnlAmtCol: '已实现盈亏 / 数量',
      rewardCol: 'PER 奖励',
      receiptCol: '交易凭证',
      invalidAmountErr: '请输入有效的 PER 数量。',
      stakedSuccess: '已将 {amount} PER 质押至金库。',
      unstakedSuccess: '已解押 {amount} PER 至可用余额。',
      claimedSuccess: '已将质押 USDC 收益领取至您的保证金金库。',
      tiers: ['基础交易者', '等级 I · 青铜', '等级 II · 白银', '等级 III · 黑曜石'],
    },
    portfolio: {
      title: '资产组合与结算账本',
      subtitle: '实时净值分析、已实现盈亏统计以及可验证的 HyperEVM 交易记录。',
      connectWallet: '连接钱包',
      realizedPnl: '已实现盈亏',
      unrealizedPnl: '未实现盈亏',
      totalVolume: '累计成交额',
      feesPaid: '累计手续费',
      winRate: '胜率',
      exportCsv: '导出 CSV',
      ledgerTitle: '链上核验结算账本',
      records: '条记录',
      emptyLedger: '暂无交易记录。',
      timestamp: '时间戳',
      action: '操作类型',
      asset: '资产',
      side: '方向',
      price: '成交价',
      notional: '名义价值',
      fee: '手续费',
      realizedPnlCol: '已实现盈亏',
      receiptCol: 'HyperEVM 凭证',
    },
    protocol: {
      title: '协议架构与风控引擎',
      subtitle: '实时预言机同步状态、HyperEVM 智能合约源码与后端风控参数。',
      oracleHealth: '预言机与引擎状态',
      oracleFeedSource: '预言机数据源',
      settlementChain: '结算网络',
      latestBlock: '最新同步区块',
      activePositions: '全网活跃持仓数',
      riskGuardrails: '流动性与保证金风控参数',
      maxLeverage: '最高杠杆 (BTC / ETH / SOL)',
      tradingFee: '交易手续费',
      tradingFeeVal: '1% 保证金手续费',
      utilCap: '资金池利用率上限',
      insuranceReserve: '保险基金储备',
      smartContracts: 'HyperEVM 智能合约',
      copyCode: '复制 Solidity 代码',
      copied: '已复制',
      contractSummaries: {
        vault: '管理 HyperEVM 原生 USDC 保证金存取、杠杆多空仓位以及确定性清算逻辑。',
        oracle: '聚合 HyperEVM 预编译价格与链下签名行情，实时更新 BTC、ETH、SOL 标记价并提供过期保护。',
        pool: '对手盘 USDC 流动性金库 (SLP)，内置利用率上限、LP 收益累计与保险基金保护机制。',
        staking: '在用户产生已实现交易亏损时铸造 PER 代币（亏损即挖矿），并将 50% 强平罚金以 USDC 分配给 PER 质押者。',
      },
    },
    receipt: {
      title: 'HyperEVM 链上交易回执',
      fetching: '正在获取交易回执…',
      status: '状态',
      settlement: '结算方式',
      onchainLabel: 'HyperEVM 主网 ERC-20',
      engineLabel: 'perax.trade 引擎账本',
      txHash: '交易哈希',
      networkBlock: '网络 / 区块高度',
      contract: '合约地址',
      method: '调用方法',
      from: '发起地址',
      gasUsed: 'Gas 消耗',
      timestamp: '时间',
    },
    app: {
      footerText: 'perax.trade · 基于 HyperEVM 的去中心化合成永续合约终端',
      blockLabel: '区块',
      walletConnected: '钱包已连接',
      openedPos: '已开仓',
      placedLimit: '已挂限价单',
      closedPos: '已平仓',
      realizedPnlLabel: '已实现盈亏',
      syntRebate: 'PER 亏损返佣',
      limitCancelled: '限价委托已撤销',
      tpslUpdated: '止盈/止损触发条件已更新',
      stakedLp: '已质押 {amount} USDC 至 SLP',
      redeemedLp: '已赎回 {slp} SLP',
      stakedSynt: '已质押 {amount} PER',
      unstakedSynt: '已解押 {amount} PER',
      claimedYield: '已领取 {amount} USDC 质押收益',
      depositVerified: '已完成 HyperEVM USDC 充值验证并入账金库',
      withdrewVault: '已从金库提取 {amount}',
      sessionExpired: '登录会话已过期，请重新连接钱包。',
    },
    enums: {
      side: {
        LONG: '做多',
        SHORT: '做空',
        NEUTRAL: '中性',
      },
      action: {
        OPEN: '开仓',
        CLOSE: '平仓',
        PARTIAL_CLOSE: '部分平仓',
        LIQUIDATION: '强平',
        LIMIT_FILL: '限价成交',
        DEPOSIT: '充值',
        WITHDRAW: '提现',
        LP_STAKE: '存入LP',
        LP_UNSTAKE: '赎回LP',
        SYNT_STAKE: '质押PER',
        SYNT_UNSTAKE: '解押PER',
        STAKING_CLAIM: '领取收益',
        TREASURY_CLAIM: '国库提取',
      },
    },
  },
};
