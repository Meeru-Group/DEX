// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice 1:1 wrapped representation of TSC native TC.
contract WrappedTC is ERC20 {
    event Deposit(address indexed account, uint256 amount);
    event Withdrawal(address indexed account, uint256 amount);

    constructor() ERC20("Wrapped TTcoin", "WTC") {}

    receive() external payable { deposit(); }

    function deposit() public payable {
        require(msg.value > 0, "ZERO_VALUE");
        _mint(msg.sender, msg.value);
        emit Deposit(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external {
        require(amount > 0, "ZERO_AMOUNT");
        _burn(msg.sender, amount);
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        require(ok, "TC_TRANSFER_FAILED");
        emit Withdrawal(msg.sender, amount);
    }
}
