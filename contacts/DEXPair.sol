// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function totalSupply() external view returns (uint256);
    function balanceOf(address a) external view returns (uint256);
    function allowance(address a,address b) external view returns (uint256);
    function approve(address,uint256) external returns(bool);
    function transfer(address,uint256) external returns(bool);
    function transferFrom(address,address,uint256) external returns(bool);
}

contract DEXPair {
    address public immutable token0;
    address public immutable token1;
    uint256 public reserve0;
    uint256 public reserve1;

    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    uint256 private constant MINIMUM_LIQUIDITY = 1000;
    uint256 private constant FEE_BPS = 30;
    uint256 private constant BPS = 10000;
    bool private locked;

    modifier nonReentrant() {
        require(!locked, "LOCKED");
        locked = true;
        _;
        locked = false;
    }

    constructor(address _token0, address _token1) {
        require(_token0 != address(0) && _token1 != address(0) && _token0 != _token1, "TOKENS");
        token0 = _token0;
        token1 = _token1;
    }

    function approve(address spender,uint256 amount) external returns(bool) {
        allowance[msg.sender][spender]=amount;
        return true;
    }

    function transfer(address to,uint256 amount) external returns(bool) {
        require(balanceOf[msg.sender] >= amount, "BAL");
        balanceOf[msg.sender]-=amount;
        balanceOf[to]+=amount;
        return true;
    }

    function transferFrom(address from,address to,uint256 amount) external returns(bool) {
        require(balanceOf[from] >= amount, "BAL");
        uint256 a=allowance[from][msg.sender];
        require(a >= amount, "ALLOW");
        if(a != type(uint256).max) allowance[from][msg.sender]=a-amount;
        balanceOf[from]-=amount;
        balanceOf[to]+=amount;
        return true;
    }

    function mint(address to) external nonReentrant returns(uint256 liquidity) {
        uint256 b0=IERC20(token0).balanceOf(address(this));
        uint256 b1=IERC20(token1).balanceOf(address(this));
        uint256 a0=b0-reserve0;
        uint256 a1=b1-reserve1;
        if(totalSupply==0) {
            uint256 root=_sqrt(a0*a1);
            require(root > MINIMUM_LIQUIDITY, "LIQ");
            balanceOf[address(0)]=MINIMUM_LIQUIDITY;
            totalSupply=MINIMUM_LIQUIDITY;
            liquidity=root-MINIMUM_LIQUIDITY;
        } else {
            uint256 l0=a0*totalSupply/reserve0;
            uint256 l1=a1*totalSupply/reserve1;
            liquidity=l0<l1?l0:l1;
        }
        require(liquidity>0,"LIQ");
        balanceOf[to]+=liquidity;
        totalSupply+=liquidity;
        _sync(b0,b1);
    }

    function burn(address to) external nonReentrant returns(uint256 a0,uint256 a1) {
        uint256 liq=balanceOf[address(this)];
        require(liq>0,"LIQ");
        a0=liq*reserve0/totalSupply;
        a1=liq*reserve1/totalSupply;
        balanceOf[address(this)]=0;
        totalSupply-=liq;
        _safeTransfer(token0,to,a0);
        _safeTransfer(token1,to,a1);
        _sync(IERC20(token0).balanceOf(address(this)),IERC20(token1).balanceOf(address(this)));
    }

    function swap(uint256 amount0Out,uint256 amount1Out,address to) external nonReentrant {
        require(amount0Out>0 || amount1Out>0,"OUT");
        require(amount0Out<reserve0 && amount1Out<reserve1,"RES");
        require(to!=token0 && to!=token1,"TO");
        if(amount0Out>0) _safeTransfer(token0,to,amount0Out);
        if(amount1Out>0) _safeTransfer(token1,to,amount1Out);

        uint256 b0=IERC20(token0).balanceOf(address(this));
        uint256 b1=IERC20(token1).balanceOf(address(this));
        uint256 a0In=b0 > reserve0-amount0Out ? b0-(reserve0-amount0Out) : 0;
        uint256 a1In=b1 > reserve1-amount1Out ? b1-(reserve1-amount1Out) : 0;
        require(a0In>0 || a1In>0,"IN");

        uint256 b0Adj=b0*BPS-a0In*FEE_BPS;
        uint256 b1Adj=b1*BPS-a1In*FEE_BPS;
        require(b0Adj*b1Adj >= reserve0*reserve1*BPS*BPS,"K");
        _sync(b0,b1);
    }

    function _sync(uint256 b0,uint256 b1) internal {
        reserve0=b0;
        reserve1=b1;
    }

    function _safeTransfer(address token,address to,uint256 amount) internal {
        (bool ok,bytes memory data)=token.call(abi.encodeWithSelector(IERC20.transfer.selector,to,amount));
        require(ok && (data.length==0 || abi.decode(data,(bool))),"TRANSFER");
    }

    function _sqrt(uint256 y) internal pure returns(uint256 z) {
        if(y>3){ z=y; uint256 x=y/2+1; while(x<z){z=x; x=(y/x+x)/2;} }
        else if(y!=0){z=1;}
    }
}
