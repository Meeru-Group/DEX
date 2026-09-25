// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "./IERC20.sol";

contract DEXPair {
    address public immutable token0;
    address public immutable token1;
    uint256 public reserve0;
    uint256 public reserve1;
    uint256 public totalSupply;
    mapping(address=>uint256) public balanceOf;
    mapping(address=>mapping(address=>uint256)) public allowance;

    uint256 public constant MINIMUM_LIQUIDITY=1000;
    uint256 private constant BPS=10000;
    uint256 private constant LP_FEE_BPS=30;
    bool private locked;

    event Approval(address indexed owner,address indexed spender,uint256 value);
    event Transfer(address indexed from,address indexed to,uint256 value);
    event Mint(address indexed sender,uint256 amount0,uint256 amount1);
    event Burn(address indexed sender,uint256 amount0,uint256 amount1,address indexed to);
    event Swap(address indexed sender,uint256 amount0In,uint256 amount1In,uint256 amount0Out,uint256 amount1Out,address indexed to);
    event Sync(uint256 reserve0,uint256 reserve1);

    modifier lock(){require(!locked,"LOCKED");locked=true;_;locked=false;}

    constructor(address a,address b){
        require(a!=address(0)&&b!=address(0)&&a!=b,"TOKENS");
        token0=a<b?a:b;
        token1=a<b?b:a;
    }

    function approve(address spender,uint256 amount) external returns(bool){
        allowance[msg.sender][spender]=amount;
        emit Approval(msg.sender,spender,amount);
        return true;
    }
    function transfer(address to,uint256 amount) external returns(bool){
        require(balanceOf[msg.sender]>=amount,"BALANCE");
        balanceOf[msg.sender]-=amount;
        balanceOf[to]+=amount;
        emit Transfer(msg.sender,to,amount);
        return true;
    }
    function transferFrom(address from,address to,uint256 amount) external returns(bool){
        require(balanceOf[from]>=amount,"BALANCE");
        uint256 a=allowance[from][msg.sender];
        require(a>=amount,"ALLOWANCE");
        if(a!=type(uint256).max) allowance[from][msg.sender]=a-amount;
        balanceOf[from]-=amount;
        balanceOf[to]+=amount;
        emit Transfer(from,to,amount);
        return true;
    }

    function mint(address to) external lock returns(uint256 liquidity){
        uint256 b0=IERC20(token0).balanceOf(address(this));
        uint256 b1=IERC20(token1).balanceOf(address(this));
        uint256 a0=b0-reserve0;
        uint256 a1=b1-reserve1;
        if(totalSupply==0){
            uint256 root=_sqrt(a0*a1);
            require(root>MINIMUM_LIQUIDITY,"INITIAL_LIQUIDITY");
            balanceOf[address(0)]=MINIMUM_LIQUIDITY;
            totalSupply=MINIMUM_LIQUIDITY;
            liquidity=root-MINIMUM_LIQUIDITY;
        } else {
            uint256 l0=a0*totalSupply/reserve0;
            uint256 l1=a1*totalSupply/reserve1;
            liquidity=l0<l1?l0:l1;
        }
        require(liquidity>0,"LIQUIDITY");
        balanceOf[to]+=liquidity;
        totalSupply+=liquidity;
        reserve0=b0;
        reserve1=b1;
        emit Transfer(address(0),to,liquidity);
        emit Mint(msg.sender,a0,a1);
        emit Sync(reserve0,reserve1);
    }

    function burn(address to) external lock returns(uint256 amount0,uint256 amount1){
        uint256 liquidity=balanceOf[address(this)];
        require(liquidity>0,"LIQUIDITY");
        uint256 b0=IERC20(token0).balanceOf(address(this));
        uint256 b1=IERC20(token1).balanceOf(address(this));
        amount0=liquidity*b0/totalSupply;
        amount1=liquidity*b1/totalSupply;
        require(amount0>0&&amount1>0,"ZERO");
        balanceOf[address(this)]=0;
        totalSupply-=liquidity;
        emit Transfer(address(this),address(0),liquidity);
        _send(token0,to,amount0);
        _send(token1,to,amount1);
        reserve0=IERC20(token0).balanceOf(address(this));
        reserve1=IERC20(token1).balanceOf(address(this));
        emit Burn(msg.sender,amount0,amount1,to);
        emit Sync(reserve0,reserve1);
    }

    function swap(uint256 amount0Out,uint256 amount1Out,address to) external lock {
        require(amount0Out>0||amount1Out>0,"OUTPUT");
        require(amount0Out<reserve0&&amount1Out<reserve1,"RESERVE");
        require(to!=token0&&to!=token1,"RECIPIENT");
        if(amount0Out>0)_send(token0,to,amount0Out);
        if(amount1Out>0)_send(token1,to,amount1Out);

        uint256 b0=IERC20(token0).balanceOf(address(this));
        uint256 b1=IERC20(token1).balanceOf(address(this));
        uint256 a0=b0>(reserve0-amount0Out)?b0-(reserve0-amount0Out):0;
        uint256 a1=b1>(reserve1-amount1Out)?b1-(reserve1-amount1Out):0;
        require(a0>0||a1>0,"INPUT");

        uint256 adjusted0=b0*BPS-a0*LP_FEE_BPS;
        uint256 adjusted1=b1*BPS-a1*LP_FEE_BPS;
        require(adjusted0*adjusted1>=reserve0*reserve1*BPS*BPS,"K");

        reserve0=b0;
        reserve1=b1;
        emit Swap(msg.sender,a0,a1,amount0Out,amount1Out,to);
        emit Sync(reserve0,reserve1);
    }

    function _send(address token,address to,uint256 amount) internal {
        (bool ok,bytes memory data)=token.call(abi.encodeWithSelector(IERC20.transfer.selector,to,amount));
        require(ok&&(data.length==0||abi.decode(data,(bool))),"TRANSFER");
    }
    function _sqrt(uint256 y) internal pure returns(uint256 z){
        if(y>3){z=y;uint256 x=y/2+1;while(x<z){z=x;x=(y/x+x)/2;}}
        else if(y!=0)z=1;
    }
}
