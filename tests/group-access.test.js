"use strict";
const assert = require("node:assert/strict");
const { getGroupAccess } = require("../api/_lib/roblox");

process.env.SESSION_SECRET = "local-test-secret-do-not-use-in-production";

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => data,
  };
}

async function runCase({ memberRole, groupRoles, isMember = true }) {
  global.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/v2/users/12345/groups/roles")) {
      return response({ data: isMember ? [{
        group: { id: 188626462, name: "Random Supermarket" },
        roles: memberRole ? [memberRole] : [],
      }] : [] });
    }
    if (url.includes("/v1/groups/188626462/roles")) {
      return response({ roles: groupRoles });
    }
    throw new Error("Unexpected mocked Roblox request: " + url);
  };
  return getGroupAccess("12345");
}

(async () => {
  const reversedRanks = await runCase({
    memberRole: { id: 7, name: "MR Manager", rank: 16 },
    groupRoles: [
      { id: 1, name: "Store Assistant", rank: 18 },
      { id: 2, name: "Store Director", rank: 15 },
    ],
  });
  assert.equal(reversedRanks.isMr, true, "MR access should work when Store Assistant is rank 18 and Store Director is rank 15");
  assert.equal(reversedRanks.verified, true, "verified staff should be allowed into the portal");

  const nonStaff = await runCase({
    memberRole: { id: 3, name: "Customer", rank: 5 },
    groupRoles: [
      { id: 1, name: "Store Assistant", rank: 10 },
      { id: 2, name: "Store Director", rank: 100 },
    ],
  });
  assert.equal(nonStaff.isGroupMember, true, "non-staff group membership should still be identified");
  assert.equal(nonStaff.verified, false, "ordinary group members must not pass staff verification");
  assert.equal(nonStaff.isStaff, false);

  const president = await runCase({
    memberRole: { id: 4, name: "President", rank: 255 },
    groupRoles: [
      { id: 1, name: "Store Assistant", rank: 10 },
      { id: 2, name: "Store Director", rank: 100 },
    ],
  });
  assert.equal(president.isPresidential, true);
  assert.equal(president.verified, true);

  const staffingCoLead = await runCase({
    memberRole: { id: 5, name: "Staffing Co lead", rank: 37 },
    groupRoles: [{ id: 1, name: "Store Assistant", rank: 18 }, { id: 2, name: "Store Director", rank: 15 }],
  });
  assert.equal(staffingCoLead.isHr, true, "The live group role Staffing Co lead must be recognized");
  assert.equal(staffingCoLead.verified, true);

  const chiefOperations = await runCase({
    memberRole: { id: 6, name: "Chief Operations Officer", rank: 6 },
    groupRoles: [{ id: 1, name: "Store Assistant", rank: 18 }, { id: 2, name: "Store Director", rank: 15 }],
  });
  assert.equal(chiefOperations.isPresidential, true, "The live group role Chief Operations Officer must be recognized");

  const chiefAdmin = await runCase({
    memberRole: { id: 8, name: "Chief Administative Officer", rank: 7 },
    groupRoles: [{ id: 1, name: "Store Assistant", rank: 18 }, { id: 2, name: "Store Director", rank: 15 }],
  });
  assert.equal(chiefAdmin.isPresidential, true, "The live group role spelling Chief Administative Officer must be recognized");

  const notMember = await runCase({ isMember: false, groupRoles: [] });
  assert.equal(notMember.isGroupMember, false);
  assert.equal(notMember.verified, false);

  console.log("PASS group access: reversed rank thresholds");
  console.log("PASS group access: non-staff group member denied");
  console.log("PASS group access: Presidential role allowed");
  console.log("PASS group access: non-member denied");
  console.log("PASS group access: Staffing Co lead recognized");
  console.log("PASS group access: Chief Operations Officer recognized");
  console.log("PASS group access: Chief Administative Officer recognized");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
