// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "./IERC20.sol";
import "./WNUMN.sol";

interface IFactory{function getPair(address,address)external view returns(address);function createPair(address,address)external returns(address);}
interface IPair{function token0()external view returns(address);function reserve0()external view returns(uint);function reserve1()external view returns(uint);function mint(address)external returns(uint);function burn(address)external returns(uint,uint);function swap(uint,uint,address)external;function transferFrom(address,address,uint)external returns(bool);}

contract DEXRouter {
    address public immutable factory;
    address public immutable wnum;
    address public immutable feeRecipient;
    uint public constant PLATFORM_FEE_BPS=5;
    uint public constant LP_FEE_BPS=30;

    constructor(address f,address w,address r){require(f!=address(0)&&w!=address(0)&&r!=address(0),"ADDR");factory=f;wnum=w;feeRecipient=r;}

    receive() external payable { revert("USE_SWAP_NATIVE"); }

    function getAmountOut(uint amountIn,uint reserveIn,uint reserveOut) public pure returns(uint){
        require(amountIn>0&&reserveIn>0&&reserveOut>0,"LIQ");
        uint x=amountIn*(10000-LP_FEE_BPS);
        return x*reserveOut/(reserveIn*10000+x);
    }

    function addLiquidity(address a,address b,uint aa,uint ab) external returns(uint){
        address p=IFactory(factory).getPair(a,b);if(p==address(0))p=IFactory(factory).createPair(a,b);
        require(IERC20(a).transferFrom(msg.sender,p,aa),"A");require(IERC20(b).transferFrom(msg.sender,p,ab),"B");
        return IPair(p).mint(msg.sender);
    }

    function addLiquidityNative(address token,uint tokenAmount) external payable returns(uint){
        require(token!=wnum,"TOKEN");
        WNUMN(payable(wnum)).deposit{value:msg.value}();
        require(IERC20(wnum).transferFrom(address(this),IFactory(factory).getPair(token,wnum),msg.value),"PAIR");
        revert("CREATE_PAIR_FIRST");
    }

    function swapExactTokensForTokens(uint amountIn,uint minOut,address[] calldata path,address to) external returns(uint out){
        require(path.length>=2,"PATH");
        uint fee=amountIn*PLATFORM_FEE_BPS/10000;uint net=amountIn-fee;
        require(IERC20(path[0]).transferFrom(msg.sender,feeRecipient,fee),"FEE");
        require(IERC20(path[0]).transferFrom(msg.sender,address(this),net),"IN");
        uint[] memory am=new uint[](path.length);am[0]=net;
        for(uint i=0;i<path.length-1;i++){
            address p=IFactory(factory).getPair(path[i],path[i+1]);require(p!=address(0),"PAIR");
            (uint rin,uint rout)=_res(p,path[i]);
            am[i+1]=getAmountOut(am[i],rin,rout);require(am[i+1]>0,"OUT");
            require(IERC20(path[i]).transfer(p,am[i]),"SEND");
            address next=i+1==path.length-1?to:IFactory(factory).getPair(path[i+1],path[i+2]);
            uint t0=uint160(IPair(p).token0());
            if(uint160(path[i])==t0)IPair(p).swap(0,am[i+1],next);else IPair(p).swap(am[i+1],0,next);
        }
        out=am[am.length-1];require(out>=minOut,"SLIP");
    }

    function swapExactNativeForTokens(uint minOut,address token,address to) external payable returns(uint out){
        require(msg.value>0,"VALUE");
        uint fee=msg.value*PLATFORM_FEE_BPS/10000;
        (bool fk,)=feeRecipient.call{value:fee}("");require(fk,"FEE");
        WNUMN(payable(wnum)).deposit{value:msg.value-fee}();
        out=_swapFromWNUMN(msg.value-fee,minOut,token,to);
    }

    function swapExactTokensForNative(uint amountIn,uint minOut,address token,address to) external returns(uint out){
        uint fee=amountIn*PLATFORM_FEE_BPS/10000;uint net=amountIn-fee;
        require(IERC20(token).transferFrom(msg.sender,feeRecipient,fee),"FEE");
        require(IERC20(token).transferFrom(msg.sender,address(this),net),"IN");
        out=_swapToWNUMN(net,minOut,token,address(this));
        WNUMN(payable(wnum)).withdraw(out);
        (bool ok,)=to.call{value:out}("");require(ok,"NATIVE");
    }

    function _swapFromWNUMN(uint amount,uint minOut,address token,address to) internal returns(uint out){
        address p=IFactory(factory).getPair(wnum,token);require(p!=address(0),"PAIR");
        require(IERC20(wnum).transfer(p,amount),"SEND");
        (uint rin,uint rout)=_res(p,wnum);out=getAmountOut(amount,rin,rout);require(out>=minOut,"SLIP");
        if(IPair(p).token0()==wnum)IPair(p).swap(0,out,to);else IPair(p).swap(out,0,to);
    }

    function _swapToWNUMN(uint amount,uint minOut,address token,address to) internal returns(uint out){
        address p=IFactory(factory).getPair(token,wnum);require(p!=address(0),"PAIR");
        require(IERC20(token).transfer(p,amount),"SEND");
        (uint rin,uint rout)=_res(p,token);out=getAmountOut(amount,rin,rout);require(out>=minOut,"SLIP");
        if(IPair(p).token0()==token)IPair(p).swap(0,out,to);else IPair(p).swap(out,0,to);
    }

    function _res(address p,address input) internal view returns(uint rin,uint rout){
        address t0=IPair(p).token0();uint r0=IPair(p).reserve0();uint r1=IPair(p).reserve1();
        if(input==t0)return(r0,r1);return(r1,r0);
    }
}
