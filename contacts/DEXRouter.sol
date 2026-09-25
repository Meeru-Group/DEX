// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20R {
    function balanceOf(address) external view returns(uint256);
    function transfer(address,uint256) external returns(bool);
    function transferFrom(address,address,uint256) external returns(bool);
    function approve(address,uint256) external returns(bool);
}

interface IFactoryR {
    function getPair(address,address) external view returns(address);
    function createPair(address,address) external returns(address);
}

interface IPairR {
    function token0() external view returns(address);
    function token1() external view returns(address);
    function reserve0() external view returns(uint256);
    function reserve1() external view returns(uint256);
    function mint(address) external returns(uint256);
    function burn(address) external returns(uint256,uint256);
    function swap(uint256,uint256,address) external;
    function transferFrom(address,address,uint256) external returns(bool);
}

contract DEXRouter {
    address public immutable factory;
    address public immutable feeRecipient;
    uint256 public constant PLATFORM_FEE_BPS = 5; // 0.05%
    uint256 public constant AMM_FEE_BPS = 30;     // 0.30%

    constructor(address _factory,address _feeRecipient){
        require(_factory!=address(0) && _feeRecipient!=address(0),"ADDR");
        factory=_factory;
        feeRecipient=_feeRecipient;
    }

    function getAmountOut(uint256 amountIn,uint256 reserveIn,uint256 reserveOut) public pure returns(uint256){
        require(amountIn>0 && reserveIn>0 && reserveOut>0,"LIQ");
        uint256 amountInWithFee=amountIn*(10000-AMM_FEE_BPS);
        return (amountInWithFee*reserveOut)/(reserveIn*10000+amountInWithFee);
    }

    function getAmountOutAfterPlatformFee(uint256 gross,uint256 reserveIn,uint256 reserveOut) public pure returns(uint256){
        uint256 platformFee=gross*PLATFORM_FEE_BPS/10000;
        return getAmountOut(gross-platformFee,reserveIn,reserveOut);
    }

    function _sort(address a,address b) internal pure returns(address,address){return a<b?(a,b):(b,a);}

    function addLiquidity(address tokenA,address tokenB,uint256 amountA,uint256 amountB) external returns(uint256 liquidity){
        address pair=IFactoryR(factory).getPair(tokenA,tokenB);
        if(pair==address(0)) pair=IFactoryR(factory).createPair(tokenA,tokenB);
        require(IERC20R(tokenA).transferFrom(msg.sender,pair,amountA),"A");
        require(IERC20R(tokenB).transferFrom(msg.sender,pair,amountB),"B");
        liquidity=IPairR(pair).mint(msg.sender);
    }

    function removeLiquidity(address tokenA,address tokenB,uint256 liquidity) external returns(uint256 amountA,uint256 amountB){
        address pair=IFactoryR(factory).getPair(tokenA,tokenB);
        require(pair!=address(0),"PAIR");
        require(IPairR(pair).transferFrom(msg.sender,pair,liquidity),"LP");
        (uint256 a0,uint256 a1)=IPairR(pair).burn(msg.sender);
        (address t0,)=_sort(tokenA,tokenB);
        if(tokenA==t0){amountA=a0; amountB=a1;} else {amountA=a1; amountB=a0;}
    }

    function swapExactTokensForTokens(uint256 amountIn,uint256 amountOutMin,address[] calldata path,address to) external returns(uint256 amountOut){
        require(path.length>=2,"PATH");
        uint256 platformFee=amountIn*PLATFORM_FEE_BPS/10000;
        uint256 net=amountIn-platformFee;
        require(IERC20R(path[0]).transferFrom(msg.sender,feeRecipient,platformFee),"FEE");
        require(IERC20R(path[0]).transferFrom(msg.sender,address(this),net),"IN");

        uint256[] memory amounts=new uint256[](path.length);
        amounts[0]=net;
        for(uint256 i=0;i<path.length-1;i++){
            address pair=IFactoryR(factory).getPair(path[i],path[i+1]);
            require(pair!=address(0),"PAIR");
            uint256 rIn; uint256 rOut;
            address t0=IPairR(pair).token0();
            if(path[i]==t0){rIn=IPairR(pair).reserve0();rOut=IPairR(pair).reserve1();}
            else {rIn=IPairR(pair).reserve1();rOut=IPairR(pair).reserve0();}
            amounts[i+1]=getAmountOut(amounts[i],rIn,rOut);
            require(amounts[i+1]>0,"OUT");
            if(i==0) require(IERC20R(path[i]).transfer(pair,amounts[i]),"SEND");
            else require(IERC20R(path[i]).transfer(pair,amounts[i]),"SEND");
        }
        amountOut=amounts[amounts.length-1];
        require(amountOut>=amountOutMin,"SLIP");
        // Execute hops backwards from the first pair by using recipient chaining.
        for(uint256 i=0;i<path.length-1;i++){
            address pair=IFactoryR(factory).getPair(path[i],path[i+1]);
            address nextTo=(i+1==path.length-1)?to:IFactoryR(factory).getPair(path[i+1],path[i+2]);
            uint256 r0=IPairR(pair).reserve0(); uint256 r1=IPairR(pair).reserve1();
            address t0=IPairR(pair).token0();
            uint256 out=amounts[i+1];
            if(path[i]==t0) IPairR(pair).swap(0,out,nextTo);
            else IPairR(pair).swap(out,0,nextTo);
        }
    }
}
