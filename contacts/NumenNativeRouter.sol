// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./DEXFactory.sol";
import "./DEXPair.sol";

/**
 * @title NumenNativeRouter
 * @notice Dual-pair router for Numen Mainnet.
 *
 * Native NUMN:
 *   0x0000000000000000000000000000000000000802
 *
 * The router supports two independent pool families:
 *   1. Native NUMN / ERC-20
 *   2. WNUMN / ERC-20
 *
 * This source is the repository's dual-router reference implementation.
 * It does NOT change an already deployed contract address.
 */
contract NumenNativeRouter is ReentrancyGuard {
    address public immutable factory;
    address public immutable nativeNUMN;
    address public immutable wnumN;
    address public immutable feeRecipient;

    uint256 public constant PLATFORM_FEE_BPS = 5; // 0.05%
    uint256 public constant AMM_FEE_BPS = 30;     // 0.30%
    uint256 public constant BPS = 10_000;

    event PairCreated(address indexed token, address indexed pair);
    event NativePairCreated(address indexed token, address indexed pair);
    event WNUMNPairCreated(address indexed token, address indexed pair);

    event SwapNUMNForToken(
        address indexed sender,
        address indexed tokenOut,
        uint256 numNIn,
        uint256 tokenOutAmount,
        address indexed to
    );
    event SwapTokenForNUMN(
        address indexed sender,
        address indexed tokenIn,
        uint256 tokenInAmount,
        uint256 numNOut,
        address indexed to
    );
    event SwapWNUMNForToken(
        address indexed sender,
        address indexed tokenOut,
        uint256 wnumNIn,
        uint256 tokenOutAmount,
        address indexed to
    );
    event SwapTokenForWNUMN(
        address indexed sender,
        address indexed tokenIn,
        uint256 tokenInAmount,
        uint256 wnumNOut,
        address indexed to
    );
    event SwapTokenForToken(
        address indexed sender,
        address indexed tokenIn,
        address indexed tokenOut,
        uint256 amountIn,
        uint256 amountOut,
        address to
    );

    event LiquidityAdded(
        address indexed sender,
        address indexed token,
        uint256 numNAmount,
        uint256 tokenAmount,
        uint256 liquidity,
        address indexed to
    );
    event LiquidityAddedWNUMN(
        address indexed sender,
        address indexed token,
        uint256 wnumNAmount,
        uint256 tokenAmount,
        uint256 liquidity,
        address indexed to
    );
    event LiquidityRemoved(
        address indexed sender,
        address indexed token,
        uint256 numNAmount,
        uint256 tokenAmount,
        uint256 liquidity,
        address indexed to
    );
    event LiquidityRemovedWNUMN(
        address indexed sender,
        address indexed token,
        uint256 wnumNAmount,
        uint256 tokenAmount,
        uint256 liquidity,
        address indexed to
    );

    constructor(
        address factory_,
        address nativeNUMN_,
        address wnumN_,
        address feeRecipient_
    ) {
        require(
            factory_ != address(0) &&
            nativeNUMN_ != address(0) &&
            wnumN_ != address(0) &&
            feeRecipient_ != address(0),
            "ZERO"
        );
        require(nativeNUMN_ != wnumN_, "SAME_NATIVE");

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
        require(token != address(0) && token != nativeNUMN && token != wnumN, "BAD_TOKEN");
        pair = DEXFactory(factory).createPair(nativeNUMN, token);
        emit PairCreated(token, pair);
        emit NativePairCreated(token, pair);
    }

    function getNativePair(address token) public view returns (address) {
        return DEXFactory(factory).getPair(nativeNUMN, token);
    }

    function createWNUMNPair(address token) external returns (address pair) {
        require(token != address(0) && token != nativeNUMN && token != wnumN, "BAD_TOKEN");
        pair = DEXFactory(factory).createPair(wnumN, token);
        emit PairCreated(token, pair);
        emit WNUMNPairCreated(token, pair);
    }

    function getWNUMNPair(address token) public view returns (address) {
        return DEXFactory(factory).getPair(wnumN, token);
    }

    function quote(
        uint256 amountIn,
        address tokenIn,
        address tokenOut
    ) public view returns (uint256) {
        address pair = DEXFactory(factory).getPair(tokenIn, tokenOut);
        require(pair != address(0), "PAIR");

        (uint256 r0, uint256 r1,) = DEXPair(pair).getReserves();
        (uint256 reserveIn, uint256 reserveOut) =
            tokenIn < tokenOut ? (r0, r1) : (r1, r0);

        require(reserveIn > 0 && reserveOut > 0, "LIQUIDITY");

        uint256 amountInWithFee = amountIn * (BPS - AMM_FEE_BPS);
        return
            (amountInWithFee * reserveOut) /
            (reserveIn * BPS + amountInWithFee);
    }

    function addLiquidityNUMN(
        address token,
        uint256 tokenAmount,
        uint256 minLiquidity,
        address to,
        uint256 deadline
    )
        external
        payable
        nonReentrant
        ensure(deadline)
        returns (uint256 liquidity)
    {
        require(msg.value > 0 && tokenAmount > 0 && to != address(0), "ZERO");

        address pair = getNativePair(token);
        require(pair != address(0), "PAIR");

        require(
            IERC20(token).transferFrom(msg.sender, pair, tokenAmount),
            "TOKEN"
        );
        _nativeTransfer(pair, msg.value);

        liquidity = DEXPair(pair).mint(to);
        require(liquidity >= minLiquidity, "LIQUIDITY_MIN");

        emit LiquidityAdded(
            msg.sender,
            token,
            msg.value,
            tokenAmount,
            liquidity,
            to
        );
    }

    function addLiquidityWNUMN(
        address token,
        uint256 tokenAmount,
        uint256 wnumNAmount,
        address to,
        uint256 deadline
    )
        external
        nonReentrant
        ensure(deadline)
        returns (uint256 liquidity)
    {
        require(
            tokenAmount > 0 &&
            wnumNAmount > 0 &&
            to != address(0),
            "ZERO"
        );

        address pair = getWNUMNPair(token);
        require(pair != address(0), "PAIR");

        require(
            IERC20(token).transferFrom(msg.sender, pair, tokenAmount),
            "TOKEN"
        );
        require(
            IERC20(wnumN).transferFrom(msg.sender, pair, wnumNAmount),
            "WNUMN"
        );

        liquidity = DEXPair(pair).mint(to);

        emit LiquidityAddedWNUMN(
            msg.sender,
            token,
            wnumNAmount,
            tokenAmount,
            liquidity,
            to
        );
    }

    function removeLiquidityNUMN(
        address token,
        uint256 liquidity,
        uint256 minNUMN,
        uint256 minToken,
        address to,
        uint256 deadline
    )
        external
        nonReentrant
        ensure(deadline)
        returns (uint256 numNAmount, uint256 tokenAmount)
    {
        require(liquidity > 0 && to != address(0), "ZERO");

        address pair = getNativePair(token);
        require(pair != address(0), "PAIR");

        require(
            IERC20(pair).transferFrom(msg.sender, pair, liquidity),
            "LP"
        );

        (uint256 a0, uint256 a1) = DEXPair(pair).burn(address(this));
        (uint256 n, uint256 t) =
            nativeNUMN < token ? (a0, a1) : (a1, a0);

        require(n >= minNUMN && t >= minToken, "SLIPPAGE");
        require(IERC20(token).transfer(to, t), "TOKEN");
        _nativeTransfer(to, n);

        emit LiquidityRemoved(msg.sender, token, n, t, liquidity, to);
        return (n, t);
    }

    function removeLiquidityWNUMN(
        address token,
        uint256 liquidity,
        uint256 minWNUMN,
        uint256 minToken,
        address to,
        uint256 deadline
    )
        external
        nonReentrant
        ensure(deadline)
        returns (uint256 wnumNAmount, uint256 tokenAmount)
    {
        require(liquidity > 0 && to != address(0), "ZERO");

        address pair = getWNUMNPair(token);
        require(pair != address(0), "PAIR");

        require(
            IERC20(pair).transferFrom(msg.sender, pair, liquidity),
            "LP"
        );

        (uint256 a0, uint256 a1) = DEXPair(pair).burn(address(this));
        (uint256 w, uint256 t) =
            wnumN < token ? (a0, a1) : (a1, a0);

        require(w >= minWNUMN && t >= minToken, "SLIPPAGE");
        require(IERC20(token).transfer(to, t), "TOKEN");
        require(IERC20(wnumN).transfer(to, w), "WNUMN");

        emit LiquidityRemovedWNUMN(
            msg.sender,
            token,
            w,
            t,
            liquidity,
            to
        );
        return (w, t);
    }

    function swapExactNUMNForTokens(
        uint256 amountOutMin,
        address tokenOut,
        address to,
        uint256 deadline
    )
        external
        payable
        nonReentrant
        ensure(deadline)
        returns (uint256 out)
    {
        require(msg.value > 0 && to != address(0), "ZERO");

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
    )
        external
        nonReentrant
        ensure(deadline)
        returns (uint256 out)
    {
        require(
            amountIn > 0 &&
            to != address(0) &&
            tokenIn != nativeNUMN &&
            tokenIn != wnumN,
            "BAD_INPUT"
        );

        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) {
            require(
                IERC20(tokenIn).transferFrom(
                    msg.sender,
                    feeRecipient,
                    fee
                ),
                "FEE"
            );
        }

        uint256 net = amountIn - fee;
        address pair = getNativePair(tokenIn);
        require(pair != address(0), "PAIR");

        require(
            IERC20(tokenIn).transferFrom(msg.sender, pair, net),
            "TOKEN"
        );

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
    )
        external
        nonReentrant
        ensure(deadline)
        returns (uint256 out)
    {
        require(amountIn > 0, "ZERO");

        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) {
            require(
                IERC20(wnumN).transferFrom(
                    msg.sender,
                    feeRecipient,
                    fee
                ),
                "FEE"
            );
        }

        uint256 net = amountIn - fee;
        address pair = getWNUMNPair(tokenOut);
        require(pair != address(0), "PAIR");

        require(
            IERC20(wnumN).transferFrom(msg.sender, pair, net),
            "WNUMN"
        );

        out = quote(net, wnumN, tokenOut);
        require(out >= amountOutMin, "SLIPPAGE");

        _swap(pair, wnumN, tokenOut, out, msg.sender);

        emit SwapWNUMNForToken(
            msg.sender,
            tokenOut,
            amountIn,
            out,
            msg.sender
        );
    }

    function swapExactTokensForWNUMN(
        uint256 amountIn,
        uint256 amountOutMin,
        address tokenIn,
        address to,
        uint256 deadline
    )
        external
        nonReentrant
        ensure(deadline)
        returns (uint256 out)
    {
        require(
            amountIn > 0 &&
            to != address(0) &&
            tokenIn != nativeNUMN &&
            tokenIn != wnumN,
            "BAD_INPUT"
        );

        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) {
            require(
                IERC20(tokenIn).transferFrom(
                    msg.sender,
                    feeRecipient,
                    fee
                ),
                "FEE"
            );
        }

        uint256 net = amountIn - fee;
        address pair = getWNUMNPair(tokenIn);
        require(pair != address(0), "PAIR");

        require(
            IERC20(tokenIn).transferFrom(msg.sender, pair, net),
            "TOKEN"
        );

        out = quote(net, tokenIn, wnumN);
        require(out >= amountOutMin, "SLIPPAGE");

        _swap(pair, tokenIn, wnumN, out, to);

        emit SwapTokenForWNUMN(
            msg.sender,
            tokenIn,
            amountIn,
            out,
            to
        );
    }

    function swapExactTokensForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address tokenIn,
        address tokenOut,
        address to,
        uint256 deadline
    )
        external
        nonReentrant
        ensure(deadline)
        returns (uint256 out)
    {
        require(
            amountIn > 0 &&
            tokenIn != tokenOut &&
            tokenIn != nativeNUMN &&
            tokenOut != nativeNUMN &&
            tokenIn != wnumN &&
            tokenOut != wnumN &&
            to != address(0),
            "BAD_INPUT"
        );

        uint256 fee = (amountIn * PLATFORM_FEE_BPS) / BPS;
        if (fee > 0) {
            require(
                IERC20(tokenIn).transferFrom(
                    msg.sender,
                    feeRecipient,
                    fee
                ),
                "FEE"
            );
        }

        uint256 net = amountIn - fee;
        address pair = DEXFactory(factory).getPair(tokenIn, tokenOut);
        require(pair != address(0), "PAIR");

        require(
            IERC20(tokenIn).transferFrom(msg.sender, pair, net),
            "TOKEN"
        );

        out = quote(net, tokenIn, tokenOut);
        require(out >= amountOutMin, "SLIPPAGE");

        _swap(pair, tokenIn, tokenOut, out, to);

        emit SwapTokenForToken(
            msg.sender,
            tokenIn,
            tokenOut,
            amountIn,
            out,
            to
        );
    }

    function _swap(
        address pair,
        address tokenIn,
        address tokenOut,
        uint256 amountOut,
        address to
    ) internal {
        if (tokenIn < tokenOut) {
            DEXPair(pair).swap(0, amountOut, to);
        } else {
            DEXPair(pair).swap(amountOut, 0, to);
        }
    }

    function _nativeTransfer(address to, uint256 amount) internal {
        require(
            IERC20(nativeNUMN).transfer(to, amount),
            "NUMN_TRANSFER"
        );
    }
}
