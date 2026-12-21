// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./TSCDEXFactory.sol";
import "./TSCDEXPair.sol";
import "./WrappedTC.sol";

/// @notice TSC-native router. It uses WTC inside pools and native TC at the UI boundary.
/// @dev 0.30% AMM fee is enforced by the pair; 0.05% platform fee is charged by this router.
contract TSCDEXRouter is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BPS = 10_000;
    uint256 public constant PLATFORM_FEE_BPS = 5;
    uint256 public constant AMM_FEE_BPS = 30;

    TSCDEXFactory public immutable factory;
    WrappedTC public immutable wtc;
    address public immutable feeRecipient;

    event PairCreated(address indexed tokenA, address indexed tokenB, address pair);
    event Swap(address indexed sender, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut, address to);
    event LiquidityAdded(address indexed sender, address indexed tokenA, address indexed tokenB, uint256 amountA, uint256 amountB, uint256 liquidity, address to);
    event LiquidityRemoved(address indexed sender, address indexed tokenA, address indexed tokenB, uint256 amountA, uint256 amountB, uint256 liquidity, address to);

    constructor(address factory_, address wrappedTC_, address feeRecipient_) {
        require(factory_ != address(0) && wrappedTC_ != address(0) && feeRecipient_ != address(0), "ZERO_ADDRESS");
        require(factory_.code.length > 0 && wrappedTC_.code.length > 0, "NO_CONTRACT_CODE");
        factory = TSCDEXFactory(factory_);
        wtc = WrappedTC(payable(wrappedTC_));
        feeRecipient = feeRecipient_;
    }

    receive() external payable {}

    modifier ensure(uint256 deadline) { require(deadline >= block.timestamp, "EXPIRED"); _; }

    function createPair(address tokenA, address tokenB) external returns (address pair) {
        pair = factory.createPair(tokenA, tokenB);
        emit PairCreated(tokenA, tokenB, pair);
    }

    function createNativePair(address token) external returns (address pair) {
        require(token != address(wtc), "WRAPPED_NATIVE");
        pair = factory.createPair(address(wtc), token);
        emit PairCreated(address(wtc), token, pair);
    }

    function getNativePair(address token) public view returns (address) { return factory.getPair(address(wtc), token); }

    function quote(uint256 amountIn, address tokenIn, address tokenOut) public view returns (uint256 amountOut) {
        require(amountIn > 0 && tokenIn != tokenOut, "BAD_INPUT");
        address pair = factory.getPair(tokenIn, tokenOut);
        require(pair != address(0), "PAIR_NOT_FOUND");
        (uint256 r0, uint256 r1,) = TSCDEXPair(pair).getReserves();
        (uint256 reserveIn, uint256 reserveOut) = tokenIn < tokenOut ? (r0, r1) : (r1, r0);
        require(reserveIn > 0 && reserveOut > 0, "NO_LIQUIDITY");
        uint256 amountInWithFee = amountIn * (BPS - AMM_FEE_BPS);
        amountOut = amountInWithFee * reserveOut / (reserveIn * BPS + amountInWithFee);
    }

    function addLiquidityTC(
        address token,
        uint256 tokenAmountDesired,
        uint256 minTC,
        uint256 minToken,
        uint256 minLiquidity,
        address to,
        uint256 deadline
    ) external payable nonReentrant ensure(deadline) returns (uint256 liquidity) {
        require(token != address(wtc), "WRAPPED_NATIVE");
        require(msg.value > 0 && tokenAmountDesired > 0 && to != address(0), "BAD_AMOUNT");

        address pair = getNativePair(token);
        require(pair != address(0), "PAIR_NOT_FOUND");

        (uint256 tcAmount, uint256 tokenAmount) =
            _optimalAmounts(address(wtc), token, msg.value, tokenAmountDesired);

        require(tcAmount >= minTC && tokenAmount >= minToken, "SLIPPAGE");

        IERC20(token).safeTransferFrom(msg.sender, pair, tokenAmount);
        wtc.deposit{value: tcAmount}();
        IERC20(address(wtc)).safeTransfer(pair, tcAmount);

        liquidity = TSCDEXPair(pair).mint(to);
        require(liquidity >= minLiquidity, "MIN_LIQUIDITY");

        uint256 refund = msg.value - tcAmount;
        if (refund > 0) _sendTC(msg.sender, refund);

        emit LiquidityAdded(msg.sender, address(wtc), token, tcAmount, tokenAmount, liquidity, to);
    }

    function removeLiquidityTC(address token, uint256 liquidity, uint256 minTC, uint256 minToken, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 tcAmount, uint256 tokenAmount)
    {
        require(liquidity > 0 && to != address(0), "BAD_AMOUNT");
        address pair = getNativePair(token);
        require(pair != address(0), "PAIR_NOT_FOUND");
        IERC20(pair).safeTransferFrom(msg.sender, pair, liquidity);
        (uint256 a0, uint256 a1) = TSCDEXPair(pair).burn(address(this));
        (uint256 wtcAmount, uint256 tAmount) = address(wtc) < token ? (a0, a1) : (a1, a0);
        require(wtcAmount >= minTC && tAmount >= minToken, "SLIPPAGE");
        IERC20(token).safeTransfer(to, tAmount);
        wtc.withdraw(wtcAmount);
        _sendTC(to, wtcAmount);
        emit LiquidityRemoved(msg.sender, address(wtc), token, wtcAmount, tAmount, liquidity, to);
        return (wtcAmount, tAmount);
    }

    function addLiquidity(
        address tokenA,
        address tokenB,
        uint256 amountADesired,
        uint256 amountBDesired,
        uint256 amountAMin,
        uint256 amountBMin,
        uint256 minLiquidity,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 liquidity) {
        require(amountADesired > 0 && amountBDesired > 0 && to != address(0), "BAD_AMOUNT");

        address pair = factory.getPair(tokenA, tokenB);
        require(pair != address(0), "PAIR_NOT_FOUND");

        (uint256 amountA, uint256 amountB) =
            _optimalAmounts(tokenA, tokenB, amountADesired, amountBDesired);

        require(amountA >= amountAMin && amountB >= amountBMin, "SLIPPAGE");

        IERC20(tokenA).safeTransferFrom(msg.sender, pair, amountA);
        IERC20(tokenB).safeTransferFrom(msg.sender, pair, amountB);

        liquidity = TSCDEXPair(pair).mint(to);
        require(liquidity >= minLiquidity, "MIN_LIQUIDITY");

        emit LiquidityAdded(msg.sender, tokenA, tokenB, amountA, amountB, liquidity, to);
    }

    function removeLiquidity(address tokenA, address tokenB, uint256 liquidity, uint256 minA, uint256 minB, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 amountA, uint256 amountB)
    {
        require(liquidity > 0 && to != address(0), "BAD_AMOUNT");
        address pair = factory.getPair(tokenA, tokenB);
        require(pair != address(0), "PAIR_NOT_FOUND");
        IERC20(pair).safeTransferFrom(msg.sender, pair, liquidity);
        (uint256 a0, uint256 a1) = TSCDEXPair(pair).burn(address(this));
        (amountA, amountB) = tokenA < tokenB ? (a0, a1) : (a1, a0);
        require(amountA >= minA && amountB >= minB, "SLIPPAGE");
        IERC20(tokenA).safeTransfer(to, amountA);
        IERC20(tokenB).safeTransfer(to, amountB);
        emit LiquidityRemoved(msg.sender, tokenA, tokenB, amountA, amountB, liquidity, to);
    }

    function swapExactTCForTokens(uint256 amountOutMin, address tokenOut, address to, uint256 deadline)
        external payable nonReentrant ensure(deadline) returns (uint256 amountOut)
    {
        require(msg.value > 0 && to != address(0) && tokenOut != address(wtc), "BAD_INPUT");
        uint256 fee = msg.value * PLATFORM_FEE_BPS / BPS;
        if (fee > 0) _sendTC(feeRecipient, fee);
        uint256 net = msg.value - fee;
        address pair = getNativePair(tokenOut);
        require(pair != address(0), "PAIR_NOT_FOUND");
        wtc.deposit{value: net}();
        IERC20(address(wtc)).safeTransfer(pair, net);
        amountOut = quote(net, address(wtc), tokenOut);
        require(amountOut >= amountOutMin, "SLIPPAGE");
        _swap(pair, address(wtc), tokenOut, amountOut, to);
        emit Swap(msg.sender, address(wtc), tokenOut, msg.value, amountOut, to);
    }

    function swapExactTokensForTC(uint256 amountIn, uint256 amountOutMin, address tokenIn, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 amountOut)
    {
        require(amountIn > 0 && to != address(0) && tokenIn != address(wtc), "BAD_INPUT");
        uint256 fee = amountIn * PLATFORM_FEE_BPS / BPS;
        if (fee > 0) IERC20(tokenIn).safeTransferFrom(msg.sender, feeRecipient, fee);
        uint256 net = amountIn - fee;
        address pair = getNativePair(tokenIn);
        require(pair != address(0), "PAIR_NOT_FOUND");
        IERC20(tokenIn).safeTransferFrom(msg.sender, pair, net);
        amountOut = quote(net, tokenIn, address(wtc));
        require(amountOut >= amountOutMin, "SLIPPAGE");
        _swap(pair, tokenIn, address(wtc), amountOut, address(this));
        wtc.withdraw(amountOut);
        _sendTC(to, amountOut);
        emit Swap(msg.sender, tokenIn, address(wtc), amountIn, amountOut, to);
    }

    function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address tokenIn, address tokenOut, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 amountOut)
    {
        require(amountIn > 0 && to != address(0) && tokenIn != tokenOut, "BAD_INPUT");
        uint256 fee = amountIn * PLATFORM_FEE_BPS / BPS;
        if (fee > 0) IERC20(tokenIn).safeTransferFrom(msg.sender, feeRecipient, fee);
        uint256 net = amountIn - fee;
        address pair = factory.getPair(tokenIn, tokenOut);
        require(pair != address(0), "PAIR_NOT_FOUND");
        IERC20(tokenIn).safeTransferFrom(msg.sender, pair, net);
        amountOut = quote(net, tokenIn, tokenOut);
        require(amountOut >= amountOutMin, "SLIPPAGE");
        _swap(pair, tokenIn, tokenOut, amountOut, to);
        emit Swap(msg.sender, tokenIn, tokenOut, amountIn, amountOut, to);
    }

    function _optimalAmounts(
        address tokenA,
        address tokenB,
        uint256 amountADesired,
        uint256 amountBDesired
    ) private view returns (uint256 amountA, uint256 amountB) {
        address pair = factory.getPair(tokenA, tokenB);
        require(pair != address(0), "PAIR_NOT_FOUND");

        (uint256 reserve0, uint256 reserve1,) = TSCDEXPair(pair).getReserves();

        (uint256 reserveA, uint256 reserveB) = tokenA < tokenB
            ? (reserve0, reserve1)
            : (reserve1, reserve0);

        if (reserveA == 0 && reserveB == 0) {
            return (amountADesired, amountBDesired);
        }

        require(reserveA > 0 && reserveB > 0, "BAD_RESERVES");

        uint256 amountBOptimal = amountADesired * reserveB / reserveA;

        if (amountBOptimal <= amountBDesired) {
            require(amountBOptimal > 0, "INSUFFICIENT_AMOUNT");
            return (amountADesired, amountBOptimal);
        }

        uint256 amountAOptimal = amountBDesired * reserveA / reserveB;

        require(
            amountAOptimal > 0 && amountAOptimal <= amountADesired,
            "INSUFFICIENT_AMOUNT"
        );

        return (amountAOptimal, amountBDesired);
    }

    function _swap(address pair, address tokenIn, address tokenOut, uint256 amountOut, address to) private {
        if (tokenIn < tokenOut) TSCDEXPair(pair).swap(0, amountOut, to);
        else TSCDEXPair(pair).swap(amountOut, 0, to);
    }

    function _sendTC(address to, uint256 amount) private {
        (bool ok,) = payable(to).call{value: amount}("");
        require(ok, "TC_TRANSFER_FAILED");
    }
}
