// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract WNUMN {
    string public constant name = "Wrapped Numen";
    string public constant symbol = "WNUMN";
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address=>uint256) public balanceOf;
    mapping(address=>mapping(address=>uint256)) public allowance;

    event Deposit(address indexed dst,uint256 wad);
    event Withdrawal(address indexed src,uint256 wad);
    event Approval(address indexed owner,address indexed spender,uint256 value);
    event Transfer(address indexed from,address indexed to,uint256 value);

    receive() external payable { deposit(); }

    function deposit() public payable {
        balanceOf[msg.sender] += msg.value;
        totalSupply += msg.value;
        emit Deposit(msg.sender,msg.value);
        emit Transfer(address(0),msg.sender,msg.value);
    }

    function withdraw(uint256 wad) external {
        require(balanceOf[msg.sender] >= wad,"BALANCE");
        balanceOf[msg.sender] -= wad;
        totalSupply -= wad;
        (bool ok,) = msg.sender.call{value:wad}("");
        require(ok,"NATIVE_TRANSFER");
        emit Withdrawal(msg.sender,wad);
        emit Transfer(msg.sender,address(0),wad);
    }

    function approve(address spender,uint256 amount) external returns(bool) {
        allowance[msg.sender][spender]=amount;
        emit Approval(msg.sender,spender,amount);
        return true;
    }
    function transfer(address to,uint256 amount) external returns(bool) {
        return _transfer(msg.sender,to,amount);
    }
    function transferFrom(address from,address to,uint256 amount) external returns(bool) {
        uint256 a=allowance[from][msg.sender];
        require(a>=amount,"ALLOWANCE");
        if(a!=type(uint256).max) allowance[from][msg.sender]=a-amount;
        return _transfer(from,to,amount);
    }
    function _transfer(address from,address to,uint256 amount) internal returns(bool) {
        require(balanceOf[from]>=amount,"BALANCE");
        balanceOf[from]-=amount;
        balanceOf[to]+=amount;
        emit Transfer(from,to,amount);
        return true;
    }
}
