// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
interface IERC20 {
    function totalSupply() external view returns(uint256);
    function balanceOf(address) external view returns(uint256);
    function allowance(address,address) external view returns(uint256);
    function approve(address,uint256) external returns(bool);
    function transfer(address,uint256) external returns(bool);
    function transferFrom(address,address,uint256) external returns(bool);
    function decimals() external view returns(uint8);
    function symbol() external view returns(string memory);
}
