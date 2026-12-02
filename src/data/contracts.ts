export interface SmartContractSpec {
  id: string;
  name: string;
  filename: string;
  address: string;
  chainId: number;
  summary: string;
  code: string;
}

export const HYPEREVM_USDC_ADDRESS = '0xb88339CB7199b77E23DB6E890353E22632Ba630f';
export const HYPEREVM_USDC_DECIMALS = 6;

export const HYPEREVM_CONFIG = {
  chainId: 999,
  chainIdHex: '0x3e7',
  chainName: 'HyperEVM Mainnet',
  rpcUrl: 'https://rpc.hyperliquid.xyz/evm',
  explorerUrl: 'https://explorer.hyperliquid.xyz',
  usdcAddress: HYPEREVM_USDC_ADDRESS,
  usdcDecimals: HYPEREVM_USDC_DECIMALS,
  nativeCurrency: {
    name: 'HYPE',
    symbol: 'HYPE',
    decimals: 18,
  },
};

export const SYNTRA_CONTRACTS: SmartContractSpec[] = [
  {
    id: 'vault',
    name: 'PeraxPerpVault',
    filename: 'contracts/PeraxPerpVault.sol',
    address: '0x8B5E21A0F9C4128E3A07C55D1B904E2A11C89012',
    chainId: 999,
    summary:
      'Manages native HyperEVM USDC margin deposits, leveraged Long/Short positions, and deterministic liquidations.',
    code: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IPeraxOracle {
    function getMarkPrice(bytes32 assetId) external view returns (uint256 price1e8, uint256 updatedAt);
}

interface IPeraxPool {
    function reserveLiquidity(uint256 amountUsd) external;
    function releaseLiquidity(uint256 amountUsd, int256 traderPnl) external;
}

contract PeraxPerpVault is ReentrancyGuard {
    struct Position {
        address trader;
        bytes32 assetId;
        bool isLong;
        uint256 collateralUsd;
        uint256 sizeUsd;
        uint256 entryPrice1e8;
        uint256 liquidationPrice1e8;
        uint256 openedAt;
        bool active;
    }

    IERC20 public immutable usdc;
    IPeraxOracle public immutable oracle;
    IPeraxPool public immutable pool;

    uint256 public constant BPS_DIVISOR = 10_000;
    uint256 public constant TRADING_FEE_BPS = 100; // 1.00%
    uint256 public constant MAINTENANCE_MARGIN_BPS = 4; // 0.04%
    uint256 public constant MAX_LEVERAGE = 1000;

    mapping(address => uint256) public vaultBalances;
    mapping(bytes32 => Position) public positions;

    event MarginDeposited(address indexed trader, uint256 amount);
    event MarginWithdrawn(address indexed trader, uint256 amount);
    event PositionOpened(bytes32 indexed posId, address indexed trader, bytes32 assetId, bool isLong, uint256 sizeUsd, uint256 entryPrice);
    event PositionClosed(bytes32 indexed posId, address indexed trader, int256 realizedPnl, uint256 exitPrice);
    event PositionLiquidated(bytes32 indexed posId, address indexed trader, address indexed keeper, uint256 markPrice);

    constructor(address _usdc, address _oracle, address _pool) {
        usdc = IERC20(_usdc);
        oracle = IPeraxOracle(_oracle);
        pool = IPeraxPool(_pool);
    }

    function depositMargin(uint256 amount) external nonReentrant {
        require(amount > 0, "INVALID_AMOUNT");
        usdc.transferFrom(msg.sender, address(this), amount);
        vaultBalances[msg.sender] += amount;
        emit MarginDeposited(msg.sender, amount);
    }

    function withdrawMargin(uint256 amount) external nonReentrant {
        require(vaultBalances[msg.sender] >= amount, "INSUFFICIENT_FREE_MARGIN");
        vaultBalances[msg.sender] -= amount;
        usdc.transfer(msg.sender, amount);
        emit MarginWithdrawn(msg.sender, amount);
    }

    function openPosition(bytes32 assetId, bool isLong, uint256 collateralUsd, uint256 leverage) external nonReentrant returns (bytes32 posId) {
        require(leverage >= 1 && leverage <= MAX_LEVERAGE, "INVALID_LEVERAGE");
        uint256 sizeUsd = collateralUsd * leverage;
        uint256 openFee = (collateralUsd * TRADING_FEE_BPS) / BPS_DIVISOR;
        require(vaultBalances[msg.sender] >= collateralUsd + openFee, "INSUFFICIENT_COLLATERAL");

        (uint256 markPrice, uint256 updatedAt) = oracle.getMarkPrice(assetId);
        require(block.timestamp - updatedAt <= 30, "STALE_ORACLE_PRICE");

        vaultBalances[msg.sender] -= (collateralUsd + openFee);
        pool.reserveLiquidity(sizeUsd);

        uint256 liqDelta = (markPrice * (BPS_DIVISOR - MAINTENANCE_MARGIN_BPS * leverage)) / (leverage * BPS_DIVISOR);
        uint256 liqPrice = isLong ? markPrice - liqDelta : markPrice + liqDelta;

        posId = keccak256(abi.encodePacked(msg.sender, assetId, block.timestamp, sizeUsd));
        positions[posId] = Position({
            trader: msg.sender,
            assetId: assetId,
            isLong: isLong,
            collateralUsd: collateralUsd,
            sizeUsd: sizeUsd,
            entryPrice1e8: markPrice,
            liquidationPrice1e8: liqPrice,
            openedAt: block.timestamp,
            active: true
        });

        emit PositionOpened(posId, msg.sender, assetId, isLong, sizeUsd, markPrice);
    }
}`,
  },
  {
    id: 'oracle',
    name: 'PeraxOracle',
    filename: 'contracts/PeraxOracle.sol',
    address: '0x2E81F40B93A12cE5410B4A9970fD3E02b67E102C',
    chainId: 999,
    summary:
      'Aggregates real-time BTC, ETH, and SOL spot/mark prices from HyperEVM precompiles and off-chain signed feeds with staleness protection.',
    code: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract PeraxOracle {
    struct PriceFeed {
        uint256 markPrice1e8;
        uint256 indexPrice1e8;
        uint256 updatedAt;
    }

    address public governance;
    mapping(address => bool) public authorizedRelayers;
    mapping(bytes32 => PriceFeed) public feeds;

    uint256 public constant MAX_DEVIATION_BPS = 250; // 2.5%

    event PriceUpdated(bytes32 indexed assetId, uint256 markPrice, uint256 indexPrice, uint256 timestamp);

    constructor() {
        governance = msg.sender;
        authorizedRelayers[msg.sender] = true;
    }

    function updatePrices(
        bytes32[] calldata assetIds,
        uint256[] calldata markPrices,
        uint256[] calldata indexPrices
    ) external {
        require(authorizedRelayers[msg.sender], "UNAUTHORIZED_RELAYER");
        for (uint256 i = 0; i < assetIds.length; i++) {
            feeds[assetIds[i]] = PriceFeed({
                markPrice1e8: markPrices[i],
                indexPrice1e8: indexPrices[i],
                updatedAt: block.timestamp
            });
            emit PriceUpdated(assetIds[i], markPrices[i], indexPrices[i], block.timestamp);
        }
    }

    function getMarkPrice(bytes32 assetId) external view returns (uint256, uint256) {
        PriceFeed memory feed = feeds[assetId];
        require(feed.markPrice1e8 > 0, "FEED_NOT_INITIALIZED");
        return (feed.markPrice1e8, feed.updatedAt);
    }
}`,
  },
  {
    id: 'pool',
    name: 'PeraxLiquidityPool',
    filename: 'contracts/PeraxLiquidityPool.sol',
    address: '0x9C10D44E5A713bB019C82E5D04A1f7738B90F5D2',
    chainId: 999,
    summary:
      'Counterparty USDC liquidity vault (SLP) with utilization caps, fee accrual to LPs, and automated insurance fund protection.',
    code: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract PeraxLiquidityPool {
    IERC20 public immutable usdc;
    address public perpVault;

    uint256 public totalAssetsUsd;
    uint256 public reservedOiUsd;
    uint256 public totalSlpSupply;
    uint256 public constant MAX_UTILIZATION_BPS = 8000; // 80%

    mapping(address => uint256) public slpBalances;

    event LiquidityStaked(address indexed lp, uint256 usdcAmount, uint256 slpMinted);
    event LiquidityUnstaked(address indexed lp, uint256 slpBurned, uint256 usdcReturned);

    constructor(address _usdc, address _perpVault) {
        usdc = IERC20(_usdc);
        perpVault = _perpVault;
    }

    function slpPrice1e6() public view returns (uint256) {
        if (totalSlpSupply == 0) return 1e6;
        return (totalAssetsUsd * 1e6) / totalSlpSupply;
    }

    function stake(uint256 usdcAmount) external {
        require(usdcAmount > 0, "ZERO_DEPOSIT");
        uint256 mintedSlp = (usdcAmount * 1e6) / slpPrice1e6();
        usdc.transferFrom(msg.sender, address(this), usdcAmount);
        totalAssetsUsd += usdcAmount;
        totalSlpSupply += mintedSlp;
        slpBalances[msg.sender] += mintedSlp;
        emit LiquidityStaked(msg.sender, usdcAmount, mintedSlp);
    }

    function reserveLiquidity(uint256 amountUsd) external {
        require(msg.sender == perpVault, "ONLY_VAULT");
        require((reservedOiUsd + amountUsd) * 10000 <= totalAssetsUsd * MAX_UTILIZATION_BPS, "POOL_UTILIZATION_CAP");
        reservedOiUsd += amountUsd;
    }
}`,
  },
  {
    id: 'staking',
    name: 'PeraxStakingVault',
    filename: 'contracts/PeraxStakingVault.sol',
    address: '0x4F2A78E1C903D2281A55E61C47B29A310B88D410',
    chainId: 999,
    summary:
      'Mints PER project tokens on realized trading losses (Loss-to-Earn) and distributes 50% of protocol liquidation penalties in USDC to PER stakers with tier multipliers.',
    code: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract PeraxStakingVault {
    IERC20 public immutable perToken;
    IERC20 public immutable usdc;
    address public perpVault;

    uint256 public constant BASE_PER_PER_LOSS_USD = 10e18;
    uint256 public totalStakedPer;
    uint256 public accUsdcPerToken;

    mapping(address => uint256) public stakedBalance;
    mapping(address => uint256) public rewardDebt;

    event LossRebateMinted(address indexed trader, uint256 lossUsd, uint256 perMinted);
    event PerStaked(address indexed staker, uint256 amount);
    event PerUnstaked(address indexed staker, uint256 amount);
    event UsdcYieldClaimed(address indexed staker, uint256 usdcAmount);

    constructor(address _perToken, address _usdc, address _perpVault) {
        perToken = IERC20(_perToken);
        usdc = IERC20(_usdc);
        perpVault = _perpVault;
    }

    function lossMiningMultiplierBps(address trader) public view returns (uint256) {
        uint256 staked = stakedBalance[trader];
        if (staked >= 50_000e18) return 20_000; // 2.00x
        if (staked >= 10_000e18) return 15_000; // 1.50x
        if (staked >= 1_000e18) return 12_500;  // 1.25x
        return 10_000; // 1.00x
    }

    function stake(uint256 amount) external {
        require(amount > 0, "ZERO_AMOUNT");
        perToken.transferFrom(msg.sender, address(this), amount);
        stakedBalance[msg.sender] += amount;
        totalStakedPer += amount;
        rewardDebt[msg.sender] = (stakedBalance[msg.sender] * accUsdcPerToken) / 1e18;
        emit PerStaked(msg.sender, amount);
    }
}`,
  },
];
