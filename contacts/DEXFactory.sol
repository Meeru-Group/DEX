// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "./DEXPair.sol";
contract DEXFactory {
    mapping(address=>mapping(address=>address)) public getPair;
    address[] public allPairs;
    event PairCreated(address indexed token0,address indexed token1,address pair);
    function allPairsLength() external view returns(uint){return allPairs.length;}
    function createPair(address a,address b) external returns(address p){
        require(a!=b&&a!=address(0)&&b!=address(0),"TOKENS");
        (address x,address y)=a<b?(a,b):(b,a);require(getPair[x][y]==address(0),"EXISTS");
        p=address(new DEXPair(x,y));getPair[x][y]=p;getPair[y][x]=p;allPairs.push(p);emit PairCreated(x,y,p);
    }
}
