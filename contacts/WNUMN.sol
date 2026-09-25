// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract WNUMN {
    string public constant name="Wrapped Numen";
    string public constant symbol="WNUMN";
    uint8 public constant decimals=18;
    uint256 public totalSupply;
    mapping(address=>uint256) public balanceOf;
    mapping(address=>mapping(address=>uint256)) public allowance;

    event Deposit(address indexed dst,uint256 wad);
    event Withdrawal(address indexed src,uint256 wad);
    event Approval(address indexed owner,address indexed spender,uint256 value);
    event Transfer(address indexed from,address indexed to,uint256 value);

    receive() external payable { deposit(); }

    function deposit() public payable {
        balanceOf[msg.sender]+=msg.value;
        totalSupply+=msg.value;
        emit Deposit(msg.sender,msg.value);
        emit Transfer(address(0),msg.sender,msg.value);
    }

    function withdraw(uint256 wad) external {
        require(balanceOf[msg.sender]>=wad,"BAL");
        balanceOf[msg.sender]-=wad;
        totalSupply-=wad;
        (bool ok,)=msg.sender.call{value:wad}("");
        require(ok,"ETH");
        emit Withdrawal(msg.sender,wad);
        emit Transfer(msg.sender,address(0),wad);
    }

    function approve(address s,uint256 v) external returns(bool){
        allowance[msg.sender][s]=v;
        emit Approval(msg.sender,s,v);
        return true;
    }
    function transfer(address t,uint256 v) external returns(bool){
        return _transfer(msg.sender,t,v);
    }
    function transferFrom(address f,address t,uint256 v) external returns(bool){
        uint256 a=allowance[f][msg.sender];
        require(a>=v,"ALLOW");
        if(a!=type(uint256).max) allowance[f][msg.sender]=a-v;
        return _transfer(f,t,v);
    }
    function _transfer(address f,address t,uint256 v) internal returns(bool){
        require(balanceOf[f]>=v,"BAL");
        balanceOf[f]-=v; balanceOf[t]+=v;
        emit Transfer(f,t,v); return true;
    }
}
