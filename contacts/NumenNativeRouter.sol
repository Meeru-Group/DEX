// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./DEXFactory.sol";
import "./DEXPair.sol";
import "./WNUMN.sol";

interface INativeNUMN {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
}

/**
 * @title NumenNativeRouter
 * @notice Real Numen Mainnet router for Native NUMN and WNUMN pairs.
 *
 * Native NUMN is the Numen ERC-20-compatible precompile at 0x...0802.
 * The router never invents balances or wraps native NUMN for the native-pair path.
 *
 * AMM fee: 0.30%
 * Platform fee: 0.05%
 */
contract NumenNativeRouter is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant PLATFORM_FEE_BPS = 5;
    uint256 public constant AMM_FEE_BPS = 30;
    uint256 public constant BPS = 10_000;

    DEXFactory public immutable factory;
    address public immutable nativeNUMN;
    WNUMN public immutable wnumN;
    address public immutable feeRecipient;

    event PairCreated(address indexed token, address indexed pair, bool indexed nativePair);
    event SwapNUMNForToken(address indexed sender, address indexed token, uint256 numNIn, uint256 tokenOut, address indexed to);
    event SwapTokenForNUMN(address indexed sender, address indexed token, uint256 tokenIn, uint256 numNOut, address indexed to);
    event SwapWNUMNForToken(address indexed sender, address indexed token, uint256 wnumNIn, uint256 tokenOut, address indexed to);
    event SwapTokenForWNUMN(address indexed sender, address indexed token, uint256 tokenIn, uint256 wnumNOut, address indexed to);
    event SwapTokenForToken(address indexed sender, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut, address to);
    event LiquidityAdded(address indexed sender, address indexed token, uint256 amount0, uint256 amount1, uint256 liquidity, address indexed to, bool nativePair);
    event LiquidityRemoved(address indexed sender, address indexed token, uint256 amount0, uint256 amount1, uint256 liquidity, address indexed to, bool nativePair);

    constructor(address factory_, address nativeNUMN_, address wnumN_, address feeRecipient_) {
        require(
            factory_ != address(0) &&
            nativeNUMN_ != address(0) &&
            wnumN_ != address(0) &&
            feeRecipient_ != address(0),
            "ZERO"
        );
        require(nativeNUMN_ != wnumN_, "SAME_NATIVE");
        require(factory_.code.length > 0, "FACTORY_CODE");
        require(wnumN_.code.length > 0, "WNUMN_CODE");

        factory = DEXFactory(factory_);
        nativeNUMN = nativeNUMN_;
        wnumN = WNUMN(payable(wnumN_));
        feeRecipient = feeRecipient_;
    }

    receive() external payable {}

    modifier ensure(uint256 deadline) {
        require(deadline >= block.timestamp, "EXPIRED");
        _;
    }

    function createNativePair(address token) external returns (address pair) {
        _validateToken(token);
        pair = factory.createPair(nativeNUMN, token);
        emit PairCreated(token, pair, true);
    }

    function getNativePair(address token) public view returns (address) {
        return factory.getPair(nativeNUMN, token);
    }

    function createWNUMNPair(address token) external returns (address pair) {
        require(token != address(wnumN), "BAD_TOKEN");
        require(token != address(0), "BAD_TOKEN");
        pair = factory.createPair(address(wnumN), token);
        emit PairCreated(token, pair, false);
    }

    function getWNUMNPair(address token) public view returns (address) {
        return factory.getPair(address(wnumN), token);
    }

    function quote(uint256 amountIn, address tokenIn, address tokenOut) public view returns (uint256) {
        require(amountIn > 0 && tokenIn != address(0) && tokenOut != address(0), "BAD_QUOTE");
        require(tokenIn != tokenOut, "IDENTICAL");

        address pair = factory.getPair(tokenIn, tokenOut);
        require(pair != address(0) && pair.code.length > 0, "PAIR");

        (uint256 r0, uint256 r1,) = DEXPair(payable(pair)).getReserves();
        (uint256 reserveIn, uint256 reserveOut) =
            tokenIn < tokenOut ? (r0, r1) : (r1, r0);

        require(reserveIn > 0 && reserveOut > 0, "LIQUIDITY");

        uint256 amountInWithFee = amountIn * (BPS - AMM_FEE_BPS);
        return (amountInWithFee * reserveOut) / (reserveIn * BPS + amountInWithFee);
    }

    // ---------------------------------------------------------------------
    // Native NUMN liquidity
    // ---------------------------------------------------------------------

    function addLiquidityNUMN(
        address token,
        uint256 tokenAmount,
        uint256 minLiquidity,
        address to,
        uint256 deadline
    ) external payable nonReentrant ensure(deadline) returns (uint256 liquidity) {
        require(msg.value > 0 && tokenAmount > 0 && to != address(0), "ZERO");

        address pair = getNativePair(token);
        require(pair != address(0) && pair.code.length > 0, "PAIR");
        _assertPair(pair, nativeNUMN, token);

        uint256 beforeToken = IERC20(token).balanceOf(pair);
        IERC20(token).safeTransferFrom(msg.sender, pair, tokenAmount);
        uint256 afterToken = IERC20(token).balanceOf(pair);
        require(afterToken >= beforeToken, "TOKEN_BALANCE");
        uint256 receivedToken = afterToken - beforeToken;
        require(receivedToken > 0, "TOKEN_ZERO");

        // Deliver native NUMN directly to the pair as an EVM value transfer.
        // Numen's native balance is backed by the same runtime currency that
        // the 0x...0802 ERC-20 precompile exposes through balanceOf().
        // This avoids depending on an intermediate router balance transfer
        // during eth_call/staticCall and keeps the pair's native balance in
        // the exact account that DEXPair.mint() reads.
        _sendNativeValue(pair, msg.value);

        liquidity = DEXPair(payable(pair)).mint(to);
        require(liquidity >= minLiquidity && liquidity > 0, "LIQUIDITY_MIN");

        (uint256 r0, uint256 r1,) = DEXPair(payable(pair)).getReserves();
        require(r0 > 0 && r1 > 0, "BAD_RESERVE");

        (uint256 amount0, uint256 amount1) =
            nativeNUMN < token ? (msg.value, receivedToken) : (receivedToken, msg.value);

        emit LiquidityAdded(msg.sender, token, amount0, amount1, liquidity, to, true);
    }

    // FIX: WNUMN amount and token amount are separate inputs.
    function addLiquidityWNUMN(
        address token,
        uint256 wnumNAmount,
        uint256 tokenAmount,
        uint256 minLiquidity,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 liquidity) {
        require(wnumNAmount > 0 && tokenAmount > 0 && to != address(0), "ZERO");

        address pair = getWNUMNPair(token);
        require(pair != address(0) && pair.code.length > 0, "PAIR");
        _assertPair(pair, address(wnumN), token);

        uint256 beforeW = IERC20(address(wnumN)).balanceOf(pair);
        uint256 beforeToken = IERC20(token).balanceOf(pair);

        IERC20(address(wnumN)).safeTransferFrom(msg.sender, pair, wnumNAmount);
        IERC20(token).safeTransferFrom(msg.sender, pair, tokenAmount);

        uint256 afterW = IERC20(address(wnumN)).balanceOf(pair);
        uint256 afterToken = IERC20(token).balanceOf(pair);
        require(afterW >= beforeW && afterToken >= beforeToken, "BALANCE");
        uint256 receivedW = afterW - beforeW;
        uint256 receivedToken = afterToken - beforeToken;
        require(receivedW > 0 && receivedToken > 0, "TOKEN_ZERO");

        liquidity = DEXPair(payable(pair)).mint(to);
        require(liquidity >= minLiquidity && liquidity > 0, "LIQUIDITY_MIN");

        (uint256 amount0, uint256 amount1) =
            address(wnumN) < token ? (receivedW, receivedToken) : (receivedToken, receivedW);

        emit LiquidityAdded(msg.sender, token, amount0, amount1, liquidity, to, false);
    }

    // ---------------------------------------------------------------------
    // Liquidity removal
    // ---------------------------------------------------------------------

    function removeLiquidityNUMN(
        address token,
        uint256 liquidity,
        uint256 minNUMN,
        uint256 minToken,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 numNAmount, uint256 tokenAmount) {
        require(liquidity > 0 && to != address(0), "ZERO");

        address pair = getNativePair(token);
        require(pair != address(0) && pair.code.length > 0, "PAIR");
        _assertPair(pair, nativeNUMN, token);

        IERC20(pair).safeTransferFrom(msg.sender, pair, liquidity);
        (uint256 amount0, uint256 amount1) = DEXPair(payable(pair)).burn(address(this));

        (numNAmount, tokenAmount) =
            nativeNUMN < token ? (amount0, amount1) : (amount1, amount0);

        require(numNAmount >= minNUMN && tokenAmount >= minToken, "SLIPPAGE");

        IERC20(token).safeTransfer(to, tokenAmount);
        _nativeTransfer(to, numNAmount);

        emit LiquidityRemoved(msg.sender, token, numNAmount, tokenAmount, liquidity, to, true);
    }

    function removeLiquidityWNUMN(
        address token,
        uint256 liquidity,
        uint256 minWNUMN,
        uint256 minToken,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 wnumNAmount, uint256 tokenAmount) {
        require(liquidity > 0 && to != address(0), "ZERO");

        address pair = getWNUMNPair(token);
        require(pair != address(0) && pair.code.length > 0, "PAIR");
        _assertPair(pair, address(wnumN), token);

        IERC20(pair).safeTransferFrom(msg.sender, pair, liquidity);
        (uint256 amount0, uint256 amount1) = DEXPair(payable(pair)).burn(address(this));

        (wnumNAmount, tokenAmount) =
            address(wnumN) < token ? (amount0, amount1) : (amount1, amount0);

        require(wnumNAmount >= minWNUMN && tokenAmount >= minToken, "SLIPPAGE");

        IERC20(token).safeTransfer(to, tokenAmount);
        IERC20(address(wnumN)).safeTransfer(to, wnumNAmount);

        emit LiquidityRemoved(msg.sender, token, wnumNAmount, tokenAmount, liquidity, to, false);
    }

    // ---------------------------------------------------------------------
    // Swaps
    // ---------------------------------------------------------------------

    function swapExactNUMNForTokens(
        uint256 amountOutMin,
        address tokenOut,
        address to,
        uint256 deadline
    ) external payable nonReentrant ensure(deadline) returns (uint256 out) {
        require(msg.value > 0 && to != address(0) && tokenOut != nativeNUMN, "BAD_INPUT");

        uint256 fee = (msg.value * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) _nativeTransfer(feeRecipient, fee);
        uint256 net = msg.value - fee;
        require(net > 0, "FEE_TOO_HIGH");

        address pair = getNativePair(tokenOut);
        require(pair != address(0) && pair.code.length > 0, "PAIR");
        _assertPair(pair, nativeNUMN, tokenOut);

        _sendNativeValue(pair, net);

        out = quote(net, nativeNUMN, tokenOut);
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, nativeNUMN, tokenOut, out, to);

        emit SwapNUMNForToken(msg.sender, tokenOut, msg.value, out, to);
    }

    function swapExactTokensForNUMN(
        uint256 amountIn,
        uint256 amountOutMin,
        address tokenIn,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 out) {
        require(amountIn > 0 && to != address(0) && tokenIn != nativeNUMN, "BAD_INPUT");

        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) IERC20(tokenIn).safeTransferFrom(msg.sender, feeRecipient, fee);
        uint256 net = amountIn - fee;
        require(net > 0, "FEE_TOO_HIGH");

        address pair = getNativePair(tokenIn);
        require(pair != address(0) && pair.code.length > 0, "PAIR");
        _assertPair(pair, nativeNUMN, tokenIn);

        uint256 beforeIn = IERC20(tokenIn).balanceOf(pair);
        IERC20(tokenIn).safeTransferFrom(msg.sender, pair, net);
        uint256 afterIn = IERC20(tokenIn).balanceOf(pair);
        require(afterIn >= beforeIn, "TOKEN_BALANCE");
        uint256 received = afterIn - beforeIn;
        require(received > 0, "TOKEN_ZERO");

        out = quote(received, tokenIn, nativeNUMN);
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, tokenIn, nativeNUMN, out, address(this));
        _nativeTransfer(to, out);

        emit SwapTokenForNUMN(msg.sender, tokenIn, amountIn, out, to);
    }

    function swapExactWNUMNForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address tokenOut,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 out) {
        out = _swapExactWNUMNForTokens(amountIn, amountOutMin, tokenOut, msg.sender, deadline);
    }

    function swapExactWNUMNForTokensTo(
        uint256 amountIn,
        uint256 amountOutMin,
        address tokenOut,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 out) {
        out = _swapExactWNUMNForTokens(amountIn, amountOutMin, tokenOut, to, deadline);
    }

    function _swapExactWNUMNForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address tokenOut,
        address to,
        uint256 deadline
    ) internal returns (uint256 out) {
        require(amountIn > 0 && to != address(0) && tokenOut != address(wnumN), "BAD_INPUT");

        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) IERC20(address(wnumN)).safeTransferFrom(msg.sender, feeRecipient, fee);
        uint256 net = amountIn - fee;
        require(net > 0, "FEE_TOO_HIGH");

        address pair = getWNUMNPair(tokenOut);
        require(pair != address(0) && pair.code.length > 0, "PAIR");
        _assertPair(pair, address(wnumN), tokenOut);

        IERC20(address(wnumN)).safeTransferFrom(msg.sender, pair, net);
        out = quote(net, address(wnumN), tokenOut);
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, address(wnumN), tokenOut, out, to);

        emit SwapWNUMNForToken(msg.sender, tokenOut, amountIn, out, to);
    }

    function swapExactTokensForWNUMN(
        uint256 amountIn,
        uint256 amountOutMin,
        address tokenIn,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 out) {
        require(amountIn > 0 && to != address(0) && tokenIn != address(wnumN), "BAD_INPUT");

        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) IERC20(tokenIn).safeTransferFrom(msg.sender, feeRecipient, fee);
        uint256 net = amountIn - fee;
        require(net > 0, "FEE_TOO_HIGH");

        address pair = getWNUMNPair(tokenIn);
        require(pair != address(0) && pair.code.length > 0, "PAIR");
        _assertPair(pair, address(wnumN), tokenIn);

        uint256 beforeIn = IERC20(tokenIn).balanceOf(pair);
        IERC20(tokenIn).safeTransferFrom(msg.sender, pair, net);
        uint256 afterIn = IERC20(tokenIn).balanceOf(pair);
        require(afterIn >= beforeIn, "TOKEN_BALANCE");
        uint256 received = afterIn - beforeIn;
        require(received > 0, "TOKEN_ZERO");

        out = quote(received, tokenIn, address(wnumN));
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, tokenIn, address(wnumN), out, to);

        emit SwapTokenForWNUMN(msg.sender, tokenIn, amountIn, out, to);
    }

    function swapExactTokensForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address tokenIn,
        address tokenOut,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 out) {
        require(amountIn > 0 && tokenIn != tokenOut && to != address(0), "BAD_INPUT");
        require(tokenIn != nativeNUMN && tokenOut != nativeNUMN, "USE_NATIVE");

        address pair = factory.getPair(tokenIn, tokenOut);
        require(pair != address(0) && pair.code.length > 0, "PAIR");
        _assertPair(pair, tokenIn, tokenOut);

        // Keep fee/transfer accounting in a helper so this function stays
        // below the EVM stack limit even on non-viaIR compiler paths.
        uint256 received = _collectTokenInput(tokenIn, pair, amountIn);
        out = quote(received, tokenIn, tokenOut);
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, tokenIn, tokenOut, out, to);

        emit SwapTokenForToken(msg.sender, tokenIn, tokenOut, amountIn, out, to);
    }

    function _collectTokenInput(
        address tokenIn,
        address pair,
        uint256 amountIn
    ) internal returns (uint256 received) {
        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) {
            IERC20(tokenIn).safeTransferFrom(msg.sender, feeRecipient, fee);
        }

        uint256 net = amountIn - fee;
        require(net > 0, "FEE_TOO_HIGH");

        uint256 beforeIn = IERC20(tokenIn).balanceOf(pair);
        IERC20(tokenIn).safeTransferFrom(msg.sender, pair, net);
        uint256 afterIn = IERC20(tokenIn).balanceOf(pair);
        require(afterIn >= beforeIn, "TOKEN_BALANCE");

        received = afterIn - beforeIn;
        require(received > 0, "TOKEN_ZERO");
    }

    function _swap(
        address pair,
        address tokenIn,
        address tokenOut,
        uint256 amountOut,
        address to
    ) internal {
        require(to != address(0), "BAD_TO");
        require(amountOut > 0, "ZERO_OUTPUT");

        if (tokenIn < tokenOut) {
            DEXPair(payable(pair)).swap(0, amountOut, to);
        } else {
            DEXPair(payable(pair)).swap(amountOut, 0, to);
        }
    }

    function _assertPair(address pair, address expectedA, address expectedB) internal view {
        address token0 = DEXPair(payable(pair)).token0();
        address token1 = DEXPair(payable(pair)).token1();
        require(
            (token0 == expectedA && token1 == expectedB) ||
            (token0 == expectedB && token1 == expectedA),
            "PAIR_TOKENS"
        );
    }

    function _validateToken(address token) internal view {
        require(token != address(0) && token != nativeNUMN, "BAD_TOKEN");
    }

    function _nativeTransfer(address to, uint256 amount) internal {
        require(to != address(0), "BAD_TO");
        require(amount > 0, "ZERO");
        require(INativeNUMN(nativeNUMN).transfer(to, amount), "NUMN_TRANSFER");
    }

    function _sendNativeValue(address to, uint256 amount) internal {
        require(to != address(0), "BAD_TO");
        require(amount > 0, "ZERO");
        (bool ok,) = payable(to).call{value: amount}("");
        require(ok, "NUMN_VALUE_TRANSFER");
    }
}
