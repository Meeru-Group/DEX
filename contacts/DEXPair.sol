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
    uint256 constant MIN_LIQ=1000;
    uint256 constant BPS=10000;
    uint256 constant LP_FEE=30;
    bool private locked;

    modifier lock(){require(!locked,"LOCKED");locked=true;_;locked=false;}

    constructor(address a,address b){require(a!=b&&a!=address(0)&&b!=address(0),"TOKENS");token0=a< b?a:b;token1=a<b?b:a;}

    function approve(address s,uint256 v) external returns(bool){allowance[msg.sender][s]=v;return true;}
    function transfer(address t,uint256 v) external returns(bool){require(balanceOf[msg.sender]>=v,"BAL");balanceOf[msg.sender]-=v;balanceOf[t]+=v;return true;}
    function transferFrom(address f,address t,uint256 v) external returns(bool){
        require(balanceOf[f]>=v,"BAL");uint a=allowance[f][msg.sender];require(a>=v,"ALLOW");
        if(a!=type(uint256).max)allowance[f][msg.sender]=a-v;
        balanceOf[f]-=v;balanceOf[t]+=v;return true;
    }

    function mint(address to) external lock returns(uint256 liq){
        uint b0=IERC20(token0).balanceOf(address(this));uint b1=IERC20(token1).balanceOf(address(this));
        uint a0=b0-reserve0;uint a1=b1-reserve1;
        if(totalSupply==0){uint r=_sqrt(a0*a1);require(r>MIN_LIQ,"LIQ");balanceOf[address(0)]=MIN_LIQ;totalSupply=MIN_LIQ;liq=r-MIN_LIQ;}
        else{uint l0=a0*totalSupply/reserve0;uint l1=a1*totalSupply/reserve1;liq=l0<l1?l0:l1;}
        require(liq>0,"LIQ");balanceOf[to]+=liq;totalSupply+=liq;reserve0=b0;reserve1=b1;
    }

    function burn(address to) external lock returns(uint a0,uint a1){
        uint liq=balanceOf[address(this)];require(liq>0,"LIQ");
        a0=liq*reserve0/totalSupply;a1=liq*reserve1/totalSupply;
        balanceOf[address(this)]=0;totalSupply-=liq;
        _send(token0,to,a0);_send(token1,to,a1);
        reserve0=IERC20(token0).balanceOf(address(this));reserve1=IERC20(token1).balanceOf(address(this));
    }

    function swap(uint o0,uint o1,address to) external lock {
        require(o0>0||o1>0,"OUT");require(o0<reserve0&&o1<reserve1,"RES");
        if(o0>0)_send(token0,to,o0);if(o1>0)_send(token1,to,o1);
        uint b0=IERC20(token0).balanceOf(address(this));uint b1=IERC20(token1).balanceOf(address(this));
        uint i0=b0>reserve0-o0?b0-(reserve0-o0):0;uint i1=b1>reserve1-o1?b1-(reserve1-o1):0;
        require(i0>0||i1>0,"IN");
        uint a0=b0*BPS-i0*LP_FEE;uint a1=b1*BPS-i1*LP_FEE;
        require(a0*a1>=reserve0*reserve1*BPS*BPS,"K");
        reserve0=b0;reserve1=b1;
    }
    function _send(address t,address to,uint v) internal { (bool ok,bytes memory d)=t.call(abi.encodeWithSelector(IERC20.transfer.selector,to,v));require(ok&&(d.length==0||abi.decode(d,(bool))),"TRANSFER");}
    function _sqrt(uint y) internal pure returns(uint z){if(y>3){z=y;uint x=y/2+1;while(x<z){z=x;x=(y/x+x)/2;}}else if(y!=0)z=1;}
}
