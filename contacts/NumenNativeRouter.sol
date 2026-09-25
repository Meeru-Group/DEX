// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./DEXFactory.sol";
import "./DEXPair.sol";

contract NumenNativeRouter is ReentrancyGuard {
    address public immutable factory;
    address public immutable nativeNUMN;
    address public immutable wnumN;
    address public immutable feeRecipient;

    uint256 public constant PLATFORM_FEE_BPS = 5;
    uint256 public constant AMM_FEE_BPS = 30;
    uint256 public constant BPS = 10_000;

    event PairCreated(address indexed token, address indexed pair);
    event WNUMNPairCreated(address indexed token, address indexed pair);
    event LiquidityAdded(address indexed sender, address indexed baseToken, uint256 baseAmount, uint256 tokenAmount, uint256 liquidity, address indexed to);
    event LiquidityRemoved(address indexed sender, address indexed baseToken, uint256 baseAmount, uint256 tokenAmount, uint256 liquidity, address indexed to);
    event SwapBaseForToken(address indexed sender, address indexed baseToken, address indexed token, uint256 amountIn, uint256 amountOut, address to);
    event SwapTokenForBase(address indexed sender, address indexed baseToken, address indexed token, uint256 amountIn, uint256 amountOut, address to);
    event SwapTokenForToken(address indexed sender, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut, address to);

    constructor(address factory_, address nativeNUMN_, address wnumN_, address feeRecipient_) {
        require(factory_ != address(0) && nativeNUMN_ != address(0) && wnumN_ != address(0) && feeRecipient_ != address(0), "ZERO");
        require(nativeNUMN_ != wnumN_, "SAME_BASE");
        factory = factory_;
        nativeNUMN = nativeNUMN_;
        wnumN = wnumN_;
        feeRecipient = feeRecipient_;
    }

    receive() external payable {}

    modifier ensure(uint256 deadline) {
        require(deadline >= block.timestamp, "EXPIRED");
        _;
    }

    function createNativePair(address token) external returns (address pair) {
        require(token != address(0) && token != nativeNUMN, "BAD_TOKEN");
        pair = DEXFactory(factory).createPair(nativeNUMN, token);
        emit PairCreated(token, pair);
    }

    function createWNUMNPair(address token) external returns (address pair) {
        require(token != address(0) && token != wnumN, "BAD_TOKEN");
        pair = DEXFactory(factory).createPair(wnumN, token);
        emit WNUMNPairCreated(token, pair);
    }

    function getNativePair(address token) public view returns (address) {
        return DEXFactory(factory).getPair(nativeNUMN, token);
    }

    function getWNUMNPair(address token) public view returns (address) {
        return DEXFactory(factory).getPair(wnumN, token);
    }

    function quote(uint256 amountIn, address tokenIn, address tokenOut) public view returns (uint256) {
        address pair = DEXFactory(factory).getPair(tokenIn, tokenOut);
        require(pair != address(0), "PAIR");
        (uint256 r0, uint256 r1,) = DEXPair(pair).getReserves();
        (uint256 rin, uint256 rout) = tokenIn < tokenOut ? (r0, r1) : (r1, r0);
        require(rin > 0 && rout > 0, "LIQUIDITY");
        uint256 amountInWithFee = amountIn * (BPS - AMM_FEE_BPS);
        return (amountInWithFee * rout) / (rin * BPS + amountInWithFee);
    }

    function addLiquidityNUMN(address token, uint256 tokenAmount, uint256 minLiquidity, address to, uint256 deadline)
        external payable nonReentrant ensure(deadline) returns (uint256 liquidity)
    {
        return _addNativeLiquidity(token, tokenAmount, minLiquidity, to, deadline, msg.value);
    }

    function addLiquidityWNUMN(address token, uint256 wnumNAmount, uint256 tokenAmount, uint256 minLiquidity, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 liquidity)
    {
        require(wnumNAmount > 0 && tokenAmount > 0 && to != address(0), "ZERO");
        address pair = getWNUMNPair(token);
        require(pair != address(0), "PAIR");
        require(IERC20(wnumN).transferFrom(msg.sender, pair, wnumNAmount), "WNUMN");
        require(IERC20(token).transferFrom(msg.sender, pair, tokenAmount), "TOKEN");
        liquidity = DEXPair(pair).mint(to);
        require(liquidity >= minLiquidity, "LIQUIDITY_MIN");
        emit LiquidityAdded(msg.sender, wnumN, wnumNAmount, tokenAmount, liquidity, to);
    }

    function removeLiquidityNUMN(address token, uint256 liquidity, uint256 minNUMN, uint256 minToken, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 numNAmount, uint256 tokenAmount)
    {
        return _removeLiquidity(nativeNUMN, token, liquidity, minNUMN, minToken, to);
    }

    function removeLiquidityWNUMN(address token, uint256 liquidity, uint256 minWNUMN, uint256 minToken, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 baseAmount, uint256 tokenAmount)
    {
        return _removeLiquidity(wnumN, token, liquidity, minWNUMN, minToken, to);
    }

    function swapExactNUMNForTokens(uint256 amountOutMin, address tokenOut, address to, uint256 deadline)
        external payable nonReentrant ensure(deadline) returns (uint256 out)
    {
        return _swapBaseForToken(nativeNUMN, tokenOut, msg.value, amountOutMin, to);
    }

    function swapExactWNUMNForTokens(uint256 amountIn, uint256 amountOutMin, address tokenOut, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 out)
    {
        return _swapERC20BaseForToken(wnumN, tokenOut, amountIn, amountOutMin, to);
    }

    function swapExactTokensForNUMN(uint256 amountIn, uint256 amountOutMin, address tokenIn, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 out)
    {
        return _swapTokenForBase(tokenIn, nativeNUMN, amountIn, amountOutMin, to);
    }

    function swapExactTokensForWNUMN(uint256 amountIn, uint256 amountOutMin, address tokenIn, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 out)
    {
        return _swapTokenForBase(tokenIn, wnumN, amountIn, amountOutMin, to);
    }

    function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address tokenIn, address tokenOut, address to, uint256 deadline)
        external nonReentrant ensure(deadline) returns (uint256 out)
    {
        require(amountIn > 0 && tokenIn != tokenOut && to != address(0), "BAD_INPUT");
        require(tokenIn != nativeNUMN && tokenOut != nativeNUMN && tokenIn != wnumN && tokenOut != wnumN, "USE_BASE");
        uint256 fee = _platformFee(amountIn);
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

    function _addNativeLiquidity(address token, uint256 tokenAmount, uint256 minLiquidity, address to, uint256 deadline, uint256 nativeAmount)
        internal returns (uint256 liquidity)
    {
        require(nativeAmount > 0 && tokenAmount > 0 && to != address(0), "ZERO");
        address pair = getNativePair(token);
        require(pair != address(0), "PAIR");
        require(IERC20(token).transferFrom(msg.sender, pair, tokenAmount), "TOKEN");
        _nativeTransfer(pair, nativeAmount);
        liquidity = DEXPair(pair).mint(to);
        require(liquidity >= minLiquidity, "LIQUIDITY_MIN");
        emit LiquidityAdded(msg.sender, nativeNUMN, nativeAmount, tokenAmount, liquidity, to);
    }

    function _removeLiquidity(address baseToken, address token, uint256 liquidity, uint256 minBase, uint256 minToken, address to)
        internal returns (uint256 baseAmount, uint256 tokenAmount)
    {
        require(liquidity > 0 && to != address(0), "ZERO");
        address pair = DEXFactory(factory).getPair(baseToken, token);
        require(pair != address(0), "PAIR");
        require(IERC20(pair).transferFrom(msg.sender, pair, liquidity), "LP");
        (uint256 a0, uint256 a1) = DEXPair(pair).burn(address(this));
        (baseAmount, tokenAmount) = baseToken < token ? (a0, a1) : (a1, a0);
        require(baseAmount >= minBase && tokenAmount >= minToken, "SLIPPAGE");
        require(IERC20(token).transfer(to, tokenAmount), "TOKEN");
        require(IERC20(baseToken).transfer(to, baseAmount), "BASE");
        emit LiquidityRemoved(msg.sender, baseToken, baseAmount, tokenAmount, liquidity, to);
    }

    function _swapBaseForToken(address baseToken, address tokenOut, uint256 amountIn, uint256 amountOutMin, address to)
        internal returns (uint256 out)
    {
        require(amountIn > 0 && to != address(0) && tokenOut != address(0) && tokenOut != baseToken, "BAD_INPUT");
        uint256 fee = _platformFee(amountIn);
        if (baseToken == nativeNUMN) {
            if (fee > 0) _nativeTransfer(feeRecipient, fee);
            uint256 net = amountIn - fee;
            address pair = getNativePair(tokenOut);
            require(pair != address(0), "PAIR");
            _nativeTransfer(pair, net);
            out = quote(net, baseToken, tokenOut);
            require(out >= amountOutMin, "SLIPPAGE");
            _swap(pair, baseToken, tokenOut, out, to);
        } else {
            if (fee > 0) require(IERC20(baseToken).transferFrom(msg.sender, feeRecipient, fee), "FEE");
            uint256 net = amountIn - fee;
            address pair = getWNUMNPair(tokenOut);
            require(pair != address(0), "PAIR");
            require(IERC20(baseToken).transferFrom(msg.sender, pair, net), "BASE");
            out = quote(net, baseToken, tokenOut);
            require(out >= amountOutMin, "SLIPPAGE");
            _swap(pair, baseToken, tokenOut, out, to);
        }
        emit SwapBaseForToken(msg.sender, baseToken, tokenOut, amountIn, out, to);
    }

    function _swapERC20BaseForToken(address baseToken, address tokenOut, uint256 amountIn, uint256 amountOutMin, address to)
        internal returns (uint256 out)
    {
        require(baseToken == wnumN, "BASE");
        return _swapBaseForToken(baseToken, tokenOut, amountIn, amountOutMin, to);
    }

    function _swapTokenForBase(address tokenIn, address baseToken, uint256 amountIn, uint256 amountOutMin, address to)
        internal returns (uint256 out)
    {
        require(amountIn > 0 && to != address(0) && tokenIn != baseToken, "BAD_INPUT");
        uint256 fee = _platformFee(amountIn);
        if (fee > 0) require(IERC20(tokenIn).transferFrom(msg.sender, feeRecipient, fee), "FEE");
        uint256 net = amountIn - fee;
        address pair = DEXFactory(factory).getPair(tokenIn, baseToken);
        require(pair != address(0), "PAIR");
        require(IERC20(tokenIn).transferFrom(msg.sender, pair, net), "TOKEN");
        out = quote(net, tokenIn, baseToken);
        require(out >= amountOutMin, "SLIPPAGE");
        _swap(pair, tokenIn, baseToken, out, address(this));
        if (baseToken == nativeNUMN) _nativeTransfer(to, out);
        else require(IERC20(baseToken).transfer(to, out), "BASE");
        emit SwapTokenForBase(msg.sender, baseToken, tokenIn, amountIn, out, to);
    }

    function _platformFee(uint256 amount) internal pure returns (uint256) {
        return (amount * PLATFORM_FEE_BPS) / BPS;
    }

    function _swap(address pair, address tokenIn, address tokenOut, uint256 out, address to) internal {
        if (tokenIn < tokenOut) DEXPair(pair).swap(0, out, to);
        else DEXPair(pair).swap(out, 0, to);
    }

    function _nativeTransfer(address to, uint256 amount) internal {
        require(IERC20(nativeNUMN).transfer(to, amount), "NUMN_TRANSFER");
    }
}
