// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {SepoliaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title FHEVoteApp - 使用 FHEVM 的加密投票合约（单合约版）
/// @notice 支持创建投票、加密投票与截止后向任意用户自助授权解密（公网/本地前端 userDecrypt）
contract FHEVoteApp is SepoliaConfig {
    struct Poll {
        address creator;
        string title;
        string description;
        string[] options;
        uint256 deadline;
        bool exists;
    }

    event PollCreated(uint256 indexed pollId, address indexed creator, uint256 deadline);
    event Voted(uint256 indexed pollId, address indexed voter);

    uint256 public pollCount;
    mapping(uint256 => Poll) public polls;

    // 加密计数：pollId => optionIndex => euint32（累计票数）
    mapping(uint256 => mapping(uint256 => euint32)) private _optionCounts;

    // 防止重复投票
    mapping(uint256 => mapping(address => bool)) public hasVoted;

    /// @notice 创建投票
    function createPoll(
        string calldata title,
        string calldata description,
        string[] calldata options,
        uint256 deadline
    ) external returns (uint256 pollId) {
        require(options.length >= 2 && options.length <= 16, "INVALID_OPTIONS");
        require(deadline > block.timestamp, "INVALID_DEADLINE");

        pollId = ++pollCount;
        Poll storage p = polls[pollId];
        p.creator = msg.sender;
        p.title = title;
        p.description = description;
        for (uint256 i = 0; i < options.length; i++) {
            p.options.push(options[i]);
        }
        p.deadline = deadline;
        p.exists = true;

        emit PollCreated(pollId, msg.sender, deadline);
    }

    /// @notice 获取投票元信息
    function getPoll(uint256 pollId)
        external
        view
        returns (
            address creator,
            string memory title,
            string memory description,
            string[] memory options,
            uint256 deadline
        )
    {
        require(polls[pollId].exists, "POLL_NOT_FOUND");
        Poll storage p = polls[pollId];
        return (p.creator, p.title, p.description, p.options, p.deadline);
    }

    /// @notice 选项数量
    function getOptionCount(uint256 pollId) external view returns (uint256) {
        require(polls[pollId].exists, "POLL_NOT_FOUND");
        return polls[pollId].options.length;
    }

    /// @notice 返回某选项的加密票数句柄
    function getOptionEncryptedCount(uint256 pollId, uint256 optionIndex)
        external
        view
        returns (euint32)
    {
        require(polls[pollId].exists, "POLL_NOT_FOUND");
        require(optionIndex < polls[pollId].options.length, "BAD_OPTION");
        return _optionCounts[pollId][optionIndex];
    }

    /// @notice 加密投票（传入与选项数等长的一次性向量，所选为1，其余为0）
    /// @dev encBits.length 必须与 options.length 相等；本演示未做一热约束验证，仅作演示
    function vote(
        uint256 pollId,
        externalEuint32[] calldata encBits,
        bytes calldata inputProof
    ) external {
        require(polls[pollId].exists, "POLL_NOT_FOUND");
        require(block.timestamp < polls[pollId].deadline, "POLL_ENDED");
        require(!hasVoted[pollId][msg.sender], "ALREADY_VOTED");

        uint256 n = polls[pollId].options.length;
        require(encBits.length == n, "BAD_LENGTH");

        // 聚合计数
        for (uint256 i = 0; i < n; i++) {
            euint32 bit = FHE.fromExternal(encBits[i], inputProof);
            _optionCounts[pollId][i] = FHE.add(_optionCounts[pollId][i], bit);

            // 合约自身需要持续访问与再授权
            FHE.allowThis(_optionCounts[pollId][i]);
        }

        hasVoted[pollId][msg.sender] = true;
        emit Voted(pollId, msg.sender);
    }

    /// @notice 截止后，任何用户可自助获取对所有选项计数密文的解密权限
    /// @dev 前端随后可用 userDecrypt（EIP-712 授权签名）解密结果，实现“公开结果”
    function grantDecryptForAllOptions(uint256 pollId) external {
        require(polls[pollId].exists, "POLL_NOT_FOUND");
        require(block.timestamp >= polls[pollId].deadline, "NOT_ENDED");

        uint256 n = polls[pollId].options.length;
        for (uint256 i = 0; i < n; i++) {
            FHE.allow(_optionCounts[pollId][i], msg.sender);
        }
    }
}


