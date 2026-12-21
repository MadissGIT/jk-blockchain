const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Voting", function () {
  let poll, anna, boris;
  beforeEach(async () => {
    [anna, boris] = await ethers.getSigners();
    poll = await ethers.deployContract("Voting");
    await poll.waitForDeployment();
  });

  it("starts with the fixed question and no votes", async () => {
    expect(await poll.results()).to.deep.equal(["Провести хакатон в субботу?", 0n, 0n]);
    expect(await poll.choiceOf(anna.address)).to.equal(0);
  });

  for (const support of [true, false]) {
    it(`counts a ${support ? "yes" : "no"} vote and records the choice`, async () => {
      await poll.connect(anna).vote(support);
      expect((await poll.results()).slice(1)).to.deep.equal(support ? [1n, 0n] : [0n, 1n]);
      expect(await poll.choiceOf(anna.address)).to.equal(support ? 1 : 2);
    });

    it(`rejects a second vote even if support changes from ${support}`, async () => {
      await poll.connect(anna).vote(support);
      const before = await poll.results();
      for (const repeat of [support, !support]) {
        await expect(poll.connect(anna).vote(repeat)).to.be.revertedWith("Already voted");
      }
      expect(await poll.results()).to.deep.equal(before);
      expect(await poll.choiceOf(anna.address)).to.equal(support ? 1 : 2);
      expect(await poll.queryFilter(poll.filters.VoteCast())).to.have.length(1);
    });
  }

  it("emits VoteCast with the voter, choice and consecutive number", async () => {
    await expect(poll.connect(anna).vote(false)).to.emit(poll, "VoteCast").withArgs(anna.address, false, 1);
    await expect(poll.connect(boris).vote(true)).to.emit(poll, "VoteCast").withArgs(boris.address, true, 2);
  });

  it("keeps decisions of two independent addresses separate", async () => {
    await poll.connect(anna).vote(true);
    expect(await poll.choiceOf(boris.address)).to.equal(0);
    await poll.connect(boris).vote(false);
    expect((await poll.results()).slice(1)).to.deep.equal([1n, 1n]);
    expect(await poll.choiceOf(anna.address)).to.equal(1);
    expect(await poll.choiceOf(boris.address)).to.equal(2);
  });
});
