// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice One public, immutable poll per deployment.
contract Voting {
    enum Choice { None, Yes, No }
    mapping(address => Choice) private choices;
    uint256 private yes;
    uint256 private no;

    event VoteCast(address indexed voter, bool support, uint256 number);

    function results() external view returns (string memory question, uint256 forVotes, uint256 againstVotes) {
        return (unicode"Провести хакатон в субботу?", yes, no);
    }

    function choiceOf(address voter) external view returns (Choice) {
        return choices[voter];
    }

    function vote(bool support) external {
        require(choices[msg.sender] == Choice.None, "Already voted");
        choices[msg.sender] = support ? Choice.Yes : Choice.No;
        if (support) {
            ++yes;
        } else {
            ++no;
        }
        emit VoteCast(msg.sender, support, yes + no);
    }
}
