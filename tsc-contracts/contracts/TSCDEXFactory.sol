// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./TSCDEXPair.sol";

/// @notice Permissionless factory for independent TSC Mainnet liquidity pairs.
contract TSCDEXFactory {
    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;

    event PairCreated(address indexed token0, address indexed token1, address pair, uint256 index);

    function allPairsLength() external view returns (uint256) {
        return allPairs.length;
    }

    function createPair(address tokenA, address tokenB) external returns (address pair) {
        require(tokenA != tokenB, "IDENTICAL_TOKENS");
        require(tokenA != address(0) && tokenB != address(0), "ZERO_ADDRESS");
        require(tokenA.code.length > 0, "TOKEN_A_NOT_CONTRACT");
        require(tokenB.code.length > 0, "TOKEN_B_NOT_CONTRACT");

        (address token0, address token1) = tokenA < tokenB
            ? (tokenA, tokenB)
            : (tokenB, tokenA);
        require(getPair[token0][token1] == address(0), "PAIR_EXISTS");

        pair = address(new TSCDEXPair(token0, token1));
        getPair[token0][token1] = pair;
        getPair[token1][token0] = pair;
        allPairs.push(pair);
        emit PairCreated(token0, token1, pair, allPairs.length - 1);
    }
}
