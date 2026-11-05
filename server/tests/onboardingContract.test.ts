import test from "node:test";
import assert from "node:assert/strict";
import { contractTypeOf, isShortLinkCode, parseOnboardingContract, shortLinkCode } from "../src/services/onboardingContractRules";

test("link curto: só letras e números, 14 caracteres, sem repetir", () => {
    const codes = new Set(Array.from({ length: 500 }, () => shortLinkCode()));
    assert.equal(codes.size, 500);
    for (const c of codes) { assert.match(c, /^[A-Za-z0-9]{14}$/); assert.ok(isShortLinkCode(c)); }
    assert.equal(isShortLinkCode("eyJhbGci.abc"), false);
});

test("contrato da geração: valida formato, valor e datas", () => {
    const ok = parseOnboardingContract({ contract_format: "MRR", contract_value: "2800,50", contract_start: "2026-11-05", contract_end: "2027-05-04" });
    assert.deepEqual(ok.contract, { format: "MRR", value: 2800.5, startDate: "2026-11-05", endDate: "2027-05-04" });
    assert.match(parseOnboardingContract({ contract_format: "X" }).error!, /TCV ou MRR/);
    assert.match(parseOnboardingContract({ contract_format: "TCV", contract_value: 0 }).error!, /valor total/);
    assert.match(parseOnboardingContract({ contract_format: "MRR", contract_value: 10, contract_start: "2026-02-31", contract_end: "2026-03-01" }).error!, /início/);
    assert.match(parseOnboardingContract({ contract_format: "MRR", contract_value: 10, contract_start: "2026-11-05", contract_end: "2026-11-05" }).error!, /depois do início/);
    assert.equal(contractTypeOf("TCV"), "d0");
    assert.equal(contractTypeOf("MRR"), "monthly");
});
