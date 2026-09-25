// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "./IERC20.sol";
import "./WNUMN.sol";

interface IFactory {
    function getPair(address,address) external view returns(address);
    function createPair(address,address) external returns(address);
}
interface IPair {
    function token0() external view returns(address);
    function reserve0() external view returns(uint256);
    function reserve1() external view returns(uint256);
    function totalSupply() external view returns(uint256);
    function balanceOf(address) external view returns(uint256);
    function mint(address) external returns(uint256);
    function burn(address) external returns(uint256,uint256);
    function swap(uint256,uint256,address) external;
    function transferFrom(address,address,uint256) external returns(bool);
}

contract DEXRouter {
    address public immutable factory;
    address public immutable wnum;
    address public immutable feeRecipient;
    uint256 public constant PLATFORM_FEE_BPS=5;
    uint256 public constant LP_FEE_BPS=30;

    constructor(address f,address w,address r){
        require(f!=address(0)&&w!=address(0)&&r!=address(0),"ADDRESS");
        factory=f;wnum=w;feeRecipient=r;
    }

    function getAmountOut(uint256 amountIn,uint256 reserveIn,uint256 reserveOut) public pure returns(uint256){
        require(amountIn>0&&reserveIn>0&&reserveOut>0,"LIQUIDITY");
        uint256 input=amountIn*(10000-LP_FEE_BPS);
        return input*reserveOut/(reserveIn*10000+input);
    }

    function addLiquidity(address tokenA,address tokenB,uint256 amountA,uint256 amountB) external returns(uint256 liquidity){
        address pair=IFactory(factory).getPair(tokenA,tokenB);
        if(pair==address(0))pair=IFactory(factory).createPair(tokenA,tokenB);
        require(IERC20(tokenA).transferFrom(msg.sender,pair,amountA),"TOKEN_A");
        require(IERC20(tokenB).transferFrom(msg.sender,pair,amountB),"TOKEN_B");
        liquidity=IPair(pair).mint(msg.sender);
    }

    function addLiquidityNative(address token,uint256 tokenAmount) external payable returns(uint256 liquidity){
        require(token!=wnum&&msg.value>0&&tokenAmount>0,"INPUT");
        address pair=IFactory(factory).getPair(token,wnum);
        if(pair==address(0))pair=IFactory(factory).createPair(token,wnum);
        require(IERC20(token).transferFrom(msg.sender,pair,tokenAmount),"TOKEN");
        WNUMN(payable(wnum)).deposit{value:msg.value}();
        require(IERC20(wnum).transfer(pair,msg.value),"WNUMN");
        liquidity=IPair(pair).mint(msg.sender);
    }

    function removeLiquidity(address tokenA,address tokenB,uint256 liquidity) external returns(uint256 amountA,uint256 amountB){
        address pair=IFactory(factory).getPair(tokenA,tokenB);require(pair!=address(0),"PAIR");
        require(IPair(pair).transferFrom(msg.sender,pair,liquidity),"LP");
        (uint a0,uint a1)=IPair(pair).burn(msg.sender);
        address t0=IPair(pair).token0();
        if(tokenA==t0){amountA=a0;amountB=a1;}else{amountA=a1;amountB=a0;}
    }

    function removeLiquidityNative(address token,uint256 liquidity) external returns(uint256 amountToken,uint256 amountNative){
        address pair=IFactory(factory).getPair(token,wnum);require(pair!=address(0),"PAIR");
        require(IPair(pair).transferFrom(msg.sender,pair,liquidity),"LP");
        (uint a0,uint a1)=IPair(pair).burn(address(this));
        address t0=IPair(pair).token0();
        uint wAmount=t0==wnum?a0:a1;
        amountToken=t0==wnum?a1:a0;
        require(IERC20(token).transfer(msg.sender,amountToken),"TOKEN");
        WNUMN(payable(wnum)).withdraw(wAmount);
        (bool ok,)=msg.sender.call{value:wAmount}("");
        require(ok,"NATIVE");
        amountNative=wAmount;
    }

    function swapExactTokensForTokens(uint256 amountIn,uint256 minOut,address[] calldata path,address to) external returns(uint256 out){
        require(path.length>=2,"PATH");
        uint fee=amountIn*PLATFORM_FEE_BPS/10000;
        uint net=amountIn-fee;
        require(IERC20(path[0]).transferFrom(msg.sender,feeRecipient,fee),"PLATFORM_FEE");
        require(IERC20(path[0]).transferFrom(msg.sender,address(this),net),"INPUT");
        out=_swapTokenPath(net,minOut,path,to);
    }

    function swapExactNativeForTokens(uint256 minOut,address token,address to) external payable returns(uint256 out){
        require(msg.value>0&&token!=wnum,"INPUT");
        uint fee=msg.value*PLATFORM_FEE_BPS/10000;
        (bool fk,)=feeRecipient.call{value:fee}("");require(fk,"PLATFORM_FEE");
        WNUMN(payable(wnum)).deposit{value:msg.value-fee}();
        out=_swapSingleWnum(msg.value-fee,minOut,token,to);
    }

    function swapExactTokensForNative(uint256 amountIn,uint256 minOut,address token,address to) external returns(uint256 out){
        require(token!=wnum,"TOKEN");
        uint fee=amountIn*PLATFORM_FEE_BPS/10000;
        uint net=amountIn-fee;
        require(IERC20(token).transferFrom(msg.sender,feeRecipient,fee),"PLATFORM_FEE");
        require(IERC20(token).transferFrom(msg.sender,address(this),net),"INPUT");
        out=_swapTokenToWnum(net,minOut,token,address(this));
        WNUMN(payable(wnum)).withdraw(out);
        (bool ok,)=to.call{value:out}("");require(ok,"NATIVE");
    }

    function _swapTokenPath(uint amount,uint minOut,address[] calldata path,address to) internal returns(uint out){
        uint[] memory amounts=new uint[](path.length);
        amounts[0]=amount;
        for(uint i=0;i<path.length-1;i++){
            address pair=IFactory(factory).getPair(path[i],path[i+1]);require(pair!=address(0),"PAIR");
            (uint rin,uint rout)=_reserves(pair,path[i]);
            amounts[i+1]=getAmountOut(amounts[i],rin,rout);
            require(amounts[i+1]>0,"OUTPUT");
        }
        require(amounts[amounts.length-1]>=minOut,"SLIPPAGE");
        for(uint i=0;i<path.length-1;i++){
            address pair=IFactory(factory).getPair(path[i],path[i+1]);
            require(IERC20(path[i]).transfer(pair,amounts[i]),"SEND");
            address recipient=i+1==path.length-1?to:IFactory(factory).getPair(path[i+1],path[i+2]);
            (uint o0,uint o1)=_outputs(pair,path[i],amounts[i+1]);
            IPair(pair).swap(o0,o1,recipient);
        }
        out=amounts[amounts.length-1];
    }

    function _swapSingleWnum(uint amount,uint minOut,address token,address to) internal returns(uint out){
        address pair=IFactory(factory).getPair(wnum,token);require(pair!=address(0),"PAIR");
        (uint rin,uint rout)=_reserves(pair,wnum);
        out=getAmountOut(amount,rin,rout);require(out>=minOut,"SLIPPAGE");
        require(IERC20(wnum).transfer(pair,amount),"SEND");
        (uint o0,uint o1)=_outputs(pair,wnum,out);IPair(pair).swap(o0,o1,to);
    }

    function _swapTokenToWnum(uint amount,uint minOut,address token,address to) internal returns(uint out){
        address pair=IFactory(factory).getPair(token,wnum);require(pair!=address(0),"PAIR");
        (uint rin,uint rout)=_reserves(pair,token);
        out=getAmountOut(amount,rin,rout);require(out>=minOut,"SLIPPAGE");
        require(IERC20(token).transfer(pair,amount),"SEND");
        (uint o0,uint o1)=_outputs(pair,token,out);IPair(pair).swap(o0,o1,to);
    }

    function _reserves(address pair,address input) internal view returns(uint rin,uint rout){
        address t0=IPair(pair).token0();
        if(input==t0)return(IPair(pair).reserve0(),IPair(pair).reserve1());
        return(IPair(pair).reserve1(),IPair(pair).reserve0());
    }

    function _outputs(address pair,address input,uint amountOut) internal view returns(uint o0,uint o1){
        if(input==IPair(pair).token0())return(0,amountOut);
        return(amountOut,0);
    }
}
