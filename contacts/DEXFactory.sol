// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "./DEXPair.sol";

contract DEXFactory {
    mapping(address=>mapping(address=>address)) public getPair;
    address[] public allPairs;
    event PairCreated(address indexed token0,address indexed token1,address pair,uint256 index);

    function allPairsLength() external view returns(uint256){return allPairs.length;}
    function allPairs(uint256 index) external view returns(address){return allPairs[index];}

    function createPair(address a,address b) external returns(address pair){
        require(a!=address(0)&&b!=address(0)&&a!=b,"TOKENS");
        (address x,address y)=a<b?(a,b):(b,a);
        require(getPair[x][y]==address(0),"PAIR_EXISTS");
        pair=address(new DEXPair(x,y));
        getPair[x][y]=pair;
        getPair[y][x]=pair;
        allPairs.push(pair);
        emit PairCreated(x,y,pair,allPairs.length-1);
    }
}
