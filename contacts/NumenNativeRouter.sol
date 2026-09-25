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

contract NumenNativeRouter is ReentrancyGuard {
    using SafeERC20 for IERC20;

    DEXFactory public immutable factory;
    address public immutable nativeNUMN;
    WNUMN public immutable wnumN;
    address public immutable feeRecipient;

    uint256 public constant PLATFORM_FEE_BPS = 5; // 0.05%
    uint256 public constant AMM_FEE_BPS = 30;     // 0.30%
    uint256 public constant BPS = 10_000;

    event PairCreated(address indexed token, address indexed pair, bool indexed nativePair);
    event SwapNUMNForToken(address indexed sender, address indexed token, uint256 numNIn, uint256 tokenOut, address indexed to);
    event SwapTokenForNUMN(address indexed sender, address indexed token, uint256 tokenIn, uint256 numNOut, address indexed to);
    event SwapWNUMNForToken(address indexed sender, address indexed token, uint256 wnumNIn, uint256 tokenOut, address indexed to);
    event SwapTokenForWNUMN(address indexed sender, address indexed token, uint256 tokenIn, uint256 wnumNOut, address indexed to);
    event SwapTokenForToken(address indexed sender, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut, address to);
    event LiquidityAdded(address indexed sender, address indexed token, uint256 amount0, uint256 amount1, uint256 liquidity, address indexed to, bool indexed nativePair);
    event LiquidityRemoved(address indexed sender, address indexed token, uint256 amount0, uint256 amount1, uint256 liquidity, address indexed to, bool indexed nativePair);

    constructor(address factory_, address nativeNUMN_, address wnumN_, address feeRecipient_) {
        require(factory_ != address(0) && nativeNUMN_ != address(0) && wnumN_ != address(0) && feeRecipient_ != address(0), "ZERO");
        require(nativeNUMN_ != wnumN_, "SAME_NATIVE");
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
        require(token != address(0) && token != nativeNUMN, "BAD_TOKEN");
        pair = factory.createPair(nativeNUMN, token);
        emit PairCreated(token, pair, true);
    }

    function getNativePair(address token) public view returns (address) {
        return factory.getPair(nativeNUMN, token);
    }

    function createWNUMNPair(address token) external returns (address pair) {
        require(token != address(0) && token != address(wnumN), "BAD_TOKEN");
        pair = factory.createPair(address(wnumN), token);
        emit PairCreated(token, pair, false);
    }

    function getWNUMNPair(address token) public view returns (address) {
        return factory.getPair(address(wnumN), token);
    }

    function quote(uint256 amountIn, address tokenIn, address tokenOut) public view returns (uint256) {
        require(amountIn > 0 && tokenIn != address(0) && tokenOut != address(0) && tokenIn != tokenOut, "BAD_QUOTE");
        address pair = factory.getPair(tokenIn, tokenOut);
        require(pair != address(0), "PAIR");

        (uint256 r0, uint256 r1,) = DEXPair(pair).getReserves();
        (uint256 reserveIn, uint256 reserveOut) = tokenIn < tokenOut ? (r0, r1) : (r1, r0);
        require(reserveIn > 0 && reserveOut > 0, "LIQUIDITY");

        uint256 amountInWithFee = amountIn * (BPS - AMM_FEE_BPS);
        return (amountInWithFee * reserveOut) / (reserveIn * BPS + amountInWithFee);
    }

    function addLiquidityNUMN(
        address token,
        uint256 tokenAmount,
        uint256 minLiquidity,
        address to,
        uint256 deadline
    ) external payable nonReentrant ensure(deadline) returns (uint256 liquidity) {
        require(msg.value > 0 && tokenAmount > 0 && to != address(0), "ZERO");
        address pair = getNativePair(token);
        require(pair != address(0), "PAIR");

        uint256 beforeToken = IERC20(token).balanceOf(pair);
        IERC20(token).safeTransferFrom(msg.sender, pair, tokenAmount);
        uint256 receivedToken = IERC20(token).balanceOf(pair) - beforeToken;
        require(receivedToken > 0, "TOKEN_ZERO");

        _nativeTransfer(pair, msg.value);
        liquidity = DEXPair(pair).mint(to);
        require(liquidity >= minLiquidity, "LIQUIDITY_MIN");

        emit LiquidityAdded(msg.sender, token, msg.value, receivedToken, liquidity, to, true);
    }

    function addLiquidityWNUMN(
        address token,
        uint256 tokenAmount,
        uint256 minLiquidity,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 liquidity) {
        require(tokenAmount > 0 && to != address(0), "ZERO");
        address pair = getWNUMNPair(token);
        require(pair != address(0), "PAIR");

        uint256 beforeW = wnumN.balanceOf(pair);
        uint256 beforeToken = IERC20(token).balanceOf(pair);
        IERC20(address(wnumN)).safeTransferFrom(msg.sender, pair, tokenAmount);
        IERC20(token).safeTransferFrom(msg.sender, pair, tokenAmount);
        uint256 receivedW = wnumN.balanceOf(pair) - beforeW;
        uint256 receivedToken = IERC20(token).balanceOf(pair) - beforeToken;
        require(receivedW > 0 && receivedToken > 0, "TOKEN_ZERO");

        liquidity = DEXPair(pair).mint(to);
        require(liquidity >= minLiquidity, "LIQUIDITY_MIN");

        emit LiquidityAdded(msg.sender, token, receivedW, receivedToken, liquidity, to, false);
    }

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
        require(pair != address(0), "PAIR");

        IERC20(pair).safeTransferFrom(msg.sender, pair, liquidity);
        (uint256 amount0, uint256 amount1) = DEXPair(pair).burn(address(this));
        (numNAmount, tokenAmount) = nativeNUMN < token ? (amount0, amount1) : (amount1, amount0);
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
        require(pair != address(0), "PAIR");

        IERC20(pair).safeTransferFrom(msg.sender, pair, liquidity);
        (uint256 amount0, uint256 amount1) = DEXPair(pair).burn(address(this));
        (wnumNAmount, tokenAmount) = address(wnumN) < token ? (amount0, amount1) : (amount1, amount0);
        require(wnumNAmount >= minWNUMN && tokenAmount >= minToken, "SLIPPAGE");

        IERC20(token).safeTransfer(to, tokenAmount);
        IERC20(address(wnumN)).safeTransfer(to, wnumNAmount);
        emit LiquidityRemoved(msg.sender, token, wnumNAmount, tokenAmount, liquidity, to, false);
    }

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

        address pair = getNativePair(tokenOut);
        require(pair != address(0), "PAIR");
        _nativeTransfer(pair, net);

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

        address pair = getNativePair(tokenIn);
        require(pair != address(0), "PAIR");
        IERC20(tokenIn).safeTransferFrom(msg.sender, pair, net);

        out = quote(net, tokenIn, nativeNUMN);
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
        require(amountIn > 0 && tokenOut != address(wnumN), "BAD_INPUT");
        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) IERC20(address(wnumN)).safeTransferFrom(msg.sender, feeRecipient, fee);
        uint256 net = amountIn - fee;

        address pair = getWNUMNPair(tokenOut);
        require(pair != address(0), "PAIR");
        IERC20(address(wnumN)).safeTransferFrom(msg.sender, pair, net);

        out = quote(net, address(wnumN), tokenOut);
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, address(wnumN), tokenOut, out, msg.sender);
        emit SwapWNUMNForToken(msg.sender, tokenOut, amountIn, out, msg.sender);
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

        address pair = getWNUMNPair(tokenIn);
        require(pair != address(0), "PAIR");
        IERC20(tokenIn).safeTransferFrom(msg.sender, pair, net);

        out = quote(net, tokenIn, address(wnumN));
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

        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) IERC20(tokenIn).safeTransferFrom(msg.sender, feeRecipient, fee);
        uint256 net = amountIn - fee;

        address pair = factory.getPair(tokenIn, tokenOut);
        require(pair != address(0), "PAIR");
        IERC20(tokenIn).safeTransferFrom(msg.sender, pair, net);

        out = quote(net, tokenIn, tokenOut);
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, tokenIn, tokenOut, out, to);
        emit SwapTokenForToken(msg.sender, tokenIn, tokenOut, amountIn, out, to);
    }

    function _swap(address pair, address tokenIn, address tokenOut, uint256 amountOut, address to) internal {
        require(to != address(0), "BAD_TO");
        if (tokenIn < tokenOut) {
            DEXPair(pair).swap(0, amountOut, to);
        } else {
            DEXPair(pair).swap(amountOut, 0, to);
        }
    }

    function _nativeTransfer(address to, uint256 amount) internal {
        require(INativeNUMN(nativeNUMN).transfer(to, amount), "NUMN_TRANSFER");
    }
}
