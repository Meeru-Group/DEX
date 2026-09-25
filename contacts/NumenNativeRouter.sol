// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./DEXFactory.sol";
import "./DEXPair.sol";

/**
 * @title NumenNativeRouter
 * @notice AMM router using Numen's native NUMN ERC-20 precompile at 0x...0802.
 *         No WNUMN wrapper is used.
 *
 * Numen documents native NUMN as an ERC-20 at:
 * 0x0000000000000000000000000000000000000802
 */
contract NumenNativeRouter is ReentrancyGuard {
    address public immutable factory;
    address public immutable nativeNUMN;
    address public immutable feeRecipient;

    uint256 public constant PLATFORM_FEE_BPS = 5; // 0.05%
    uint256 public constant BPS = 10_000;

    event PairCreated(address indexed token, address indexed pair);
    event SwapNUMNForToken(address indexed sender, address indexed token, uint256 numNIn, uint256 tokenOut, address indexed to);
    event SwapTokenForNUMN(address indexed sender, address indexed token, uint256 tokenIn, uint256 numNOut, address indexed to);
    event SwapTokenForToken(address indexed sender, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut, address to);
    event LiquidityAdded(address indexed sender, address indexed token, uint256 numNAmount, uint256 tokenAmount, uint256 liquidity, address indexed to);
    event LiquidityRemoved(address indexed sender, address indexed token, uint256 numNAmount, uint256 tokenAmount, uint256 liquidity, address indexed to);

    constructor(address factory_, address nativeNUMN_, address feeRecipient_) {
        require(factory_ != address(0) && nativeNUMN_ != address(0) && feeRecipient_ != address(0), "ZERO");
        factory = factory_;
        nativeNUMN = nativeNUMN_;
        feeRecipient = feeRecipient_;
    }

    receive() external payable {}

    modifier ensure(uint256 deadline) {
        require(deadline >= block.timestamp, "EXPIRED");
        _;
    }

    function createPair(address token) external returns (address pair) {
        require(token != nativeNUMN, "NATIVE");
        pair = DEXFactory(factory).createPair(nativeNUMN, token);
        emit PairCreated(token, pair);
    }

    function getPair(address token) public view returns (address) {
        return DEXFactory(factory).getPair(nativeNUMN, token);
    }

    function quote(uint256 amountIn, address tokenIn, address tokenOut) public view returns (uint256) {
        address pair = DEXFactory(factory).getPair(tokenIn, tokenOut);
        require(pair != address(0), "PAIR");
        (uint256 r0, uint256 r1,) = DEXPair(pair).getReserves();
        (uint256 rin, uint256 rout) = tokenIn < tokenOut ? (r0, r1) : (r1, r0);
        require(rin > 0 && rout > 0, "LIQUIDITY");
        uint256 amountInWithFee = amountIn * 997;
        return (amountInWithFee * rout) / (rin * 1000 + amountInWithFee);
    }

    function addLiquidityNUMN(
        address token,
        uint256 tokenAmount,
        uint256 minLiquidity,
        address to,
        uint256 deadline
    ) external payable nonReentrant ensure(deadline) returns (uint256 liquidity) {
        require(msg.value > 0 && tokenAmount > 0 && to != address(0), "ZERO");
        address pair = getPair(token);
        require(pair != address(0), "PAIR");

        require(IERC20(token).transferFrom(msg.sender, pair, tokenAmount), "TOKEN");
        _nativeTransfer(pair, msg.value);

        liquidity = DEXPair(pair).mint(to);
        require(liquidity >= minLiquidity, "LIQUIDITY_MIN");
        emit LiquidityAdded(msg.sender, token, msg.value, tokenAmount, liquidity, to);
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
        address pair = getPair(token);
        require(pair != address(0), "PAIR");

        require(IERC20(pair).transferFrom(msg.sender, pair, liquidity), "LP");
        (uint256 a0, uint256 a1) = DEXPair(pair).burn(address(this));
        (uint256 n, uint256 t) = nativeNUMN < token ? (a0, a1) : (a1, a0);

        require(n >= minNUMN && t >= minToken, "SLIPPAGE");
        require(IERC20(token).transfer(to, t), "TOKEN");
        _nativeTransfer(to, n);

        emit LiquidityRemoved(msg.sender, token, n, t, liquidity, to);
        return (n, t);
    }

    function swapExactNUMNForTokens(
        uint256 amountOutMin,
        address tokenOut,
        address to,
        uint256 deadline
    ) external payable nonReentrant ensure(deadline) returns (uint256 out) {
        require(msg.value > 0 && to != address(0), "ZERO");
        uint256 fee = (msg.value * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) _nativeTransfer(feeRecipient, fee);
        uint256 net = msg.value - fee;

        address pair = getPair(tokenOut);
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
        require(amountIn > 0 && to != address(0), "ZERO");
        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) require(IERC20(tokenIn).transferFrom(msg.sender, feeRecipient, fee), "FEE");
        uint256 net = amountIn - fee;

        address pair = getPair(tokenIn);
        require(pair != address(0), "PAIR");
        require(IERC20(tokenIn).transferFrom(msg.sender, pair, net), "TOKEN");

        out = quote(net, tokenIn, nativeNUMN);
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, tokenIn, nativeNUMN, out, address(this));
        _nativeTransfer(to, out);

        emit SwapTokenForNUMN(msg.sender, tokenIn, amountIn, out, to);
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
        if (fee > 0) require(IERC20(tokenIn).transferFrom(msg.sender, feeRecipient, fee), "FEE");
        uint256 net = amountIn - fee;

        address pair = DEXFactory(factory).getPair(tokenIn, tokenOut);
        require(pair != address(0), "PAIR");
        require(IERC20(tokenIn).transferFrom(msg.sender, pair, net), "TOKEN");

        out = quote(net, tokenIn, tokenOut);
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, tokenIn, tokenOut, out, to);

        emit SwapTokenForToken(msg.sender, tokenIn, tokenOut, amountIn, out, to);
    }

    function _swap(address pair, address tokenIn, address tokenOut, uint256 out, address to) internal {
        if (tokenIn < tokenOut) {
            DEXPair(pair).swap(0, out, to);
        } else {
            DEXPair(pair).swap(out, 0, to);
        }
    }

    function _nativeTransfer(address to, uint256 amount) internal {
        // On Numen, native NUMN is exposed as an ERC-20 at 0x...0802.
        require(IERC20(nativeNUMN).transfer(to, amount), "NUMN_TRANSFER");
    }
}
