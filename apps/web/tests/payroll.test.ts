import { readFileSync } from "node:fs";
import { privateKeyToAccount } from "viem/accounts";
import { verifyMessage } from "viem";
import { describe, expect, it } from "vitest";
import { cleanName, fromHash, inviteLink, message, readReplies, replyLink } from "../src/lib/joining";
import { calendar, dateProblem, following, payslip, runCsv, toTime } from "../src/lib/payday";
import { cleanAmount, findWallet, fromText, guess, merge, pickSheet, problems, toDrafts, draft } from "../src/lib/roster";
import { SheetError, parseText, readSheets } from "../src/lib/sheet";

const A = "0x8101195BDC94c274b658F4c38B29CF42720e3676", B = "0x94BFB5900f49785a0551FbDE0B922e5Aa8fF60Cc", C = "0x17Aa53974CcEA88E824918D4b36dF69d685e142F";
const file = (name: string) => new Blob([readFileSync(new URL(name, import.meta.url))]);
const text = (s: string | Uint8Array<ArrayBuffer>) => new Blob([s]);
const people = (rows: string[][]) => toDrafts(rows, guess(rows)).map((d) => [d.name, d.wallet, d.amount]);

describe("reading a spreadsheet", () => {
  it("finds the people in a real workbook with a cover page, a hidden sheet, formulas and a total", async () => {
    const sheets = await readSheets(file("fixtures/payroll.xlsx"));
    expect(sheets.map((s) => s.name)).toEqual(["Cover", "Pay & people"]);
    // Net pay wins over gross pay, and 0.1 + 0.2 doesn't keep its tail.
    expect(people(pickSheet(sheets)!.rows)).toEqual([["Ann O'Neil & Co", A, "1300.25"], ["Béa Test", B, "0.3"], ["Chidi <Test>", C, "2000"]]);
  });
  it("reads our own empty template as an empty list", async () => {
    const sheets = await readSheets(file("../public/payroll-template.xlsx"));
    expect(sheets[0].rows).toEqual([["Name", "Wallet address", "Amount"]]);
    expect(people(pickSheet(sheets)!.rows)).toEqual([]);
  });
  it("reads CSV with quotes, semicolons, tabs and other encodings", async () => {
    const want = [["Ann, Jr", A, "1200.50"], ["Bo", B, "10"]];
    expect(people(parseText(`Name,Wallet,Pay\r\n"Ann, Jr",${A},"1,200.50"\r\nBo,${B},10\r\n`))).toEqual(want);
    expect(people(parseText(`\uFEFFWallet;Name;Salary\n${A};"Ann, Jr";1.200,50\n${B};Bo;10\n\n`))).toEqual(want);
    expect(people(parseText(`Ann, Jr\t${A}\t$1,200.50\nBo\t${B}\t10 cUSDC`))).toEqual(want); // pasted cells, no titles
    const wide = new Uint8Array(new Uint16Array([0xfeff, ...[...`Name\tWallet\tPay\nBéa\t${A}\t5`].map((c) => c.charCodeAt(0))]).buffer);
    expect((await readSheets(text(wide)))[0].rows[1]).toEqual(["Béa", A, "5"]);
    expect((await readSheets(text(new Uint8Array([66, 0xe9, 97, 44, 53]))))[0].rows).toEqual([["Béa", "5"]]);
  });
  it("takes one person per line in any order, and a wallet inside a link", () => {
    expect(people([["50", `https://testnet.bscscan.com/address/${A}`, "Ann"], ["60", B, "Bo"]])).toEqual([["Ann", A, "50"], ["Bo", B, "60"]]);
    expect(findWallet(`${A}ff`)).toBeUndefined();
  });
  it("doesn't take an employee number for an amount", () => {
    expect(people([["Employee ID", "Name", "Wallet"], ["1001", "Ann", A], ["1002", "Bo", B]])).toEqual([["Ann", A, ""], ["Bo", B, ""]]);
  });
  it("keeps people whose wallet isn't there yet, so it can be filled in", () => {
    expect(people([["Name", "Wallet", "Salary"], ["Ann", "", "50"]])).toEqual([["Ann", "", "50"]]);
  });
  it("explains files it can't read", async () => {
    await expect(readSheets(text(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])))).rejects.toThrow(/password/);
    await expect(readSheets(text(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])))).rejects.toThrow(SheetError);
    const cut = (await file("fixtures/payroll.xlsx").arrayBuffer()).slice(0, 2000);
    await expect(readSheets(new Blob([cut]))).rejects.toThrow(SheetError);
  });
});

describe("amounts and rows", () => {
  it("understands how people write money, and leaves anything unclear alone", () => {
    for (const [from, to] of [["$1,200.50", "1200.50"], ["1.200,50", "1200.50"], ["1 200", "1200"], ["1,234", "1234"], ["12,5", "12.5"], ["₦2,000", "2000"], ["750 USDC", "750"], ["0.1234567", "0.123457"], ["999.9999999", "1000"], [".5", ".5"]]) expect(cleanAmount(from), from).toBe(to);
    for (const odd of ["-50", "(50)", "1,2,3", "1.2.3", "TBD", "5%", "1e3"]) expect(cleanAmount(odd), odd).toBe(odd);
  });
  it("says what is wrong with a row", () => {
    const typo = A.replace("8101195B", "8101195b"), row = (wallet: string, amount = "5") => draft({ wallet, amount });
    const bad = problems([row(A), row(A.toLowerCase()), row(typo), row("0x12"), row(""), row(B, "-5"), row(C, ""), row(C.toLowerCase(), "1")], B.toLowerCase()).map((p) => p?.text);
    expect(bad).toEqual([undefined, "Same wallet as row 1.", "This address has a typo. Copy it again.", "That isn't a wallet address.", "Add a wallet address.", "That is your own wallet.", "Add an amount.", "Same wallet as row 7."]);
    expect(problems([row(C, "")], A, false)).toEqual([undefined]);
  });
});

describe("building the list", () => {
  const typed = (s: string) => fromText(s).map((d) => [d.name, d.wallet, d.amount]);
  it("reads typed lines around the wallet, in any order", () => {
    expect(typed(`Ann Test ${A} 1,200\n${B} 50 Bo\nhello\n`)).toEqual([["Ann Test", A, "1200"], ["Bo", B, "50"]]);
    expect(typed(`Ann, ${A}, 1,200.50\nBo,${B},500`)).toEqual([["Ann", A, "1200.50"], ["Bo", B, "500"]]);
    expect(typed(`Name,Wallet,Pay\nAnn,${A},500`)).toEqual([["Ann", A, "500"]]);
    expect(typed(`${A}\n${B}`)).toEqual([["", A, ""], ["", B, ""]]);
    expect(typed(`Ann\t${A}\t1,200\nBo\t${B}\t50`)).toEqual([["Ann", A, "1200"], ["Bo", B, "50"]]);
  });
  it("never turns an unquoted 1,200 into 1", () => {
    expect(people(parseText(`Name,Wallet,Pay\nAnn,${A},1,200\nBo,${B},500`))).toEqual([["Ann", A, "1200"], ["Bo", B, "500"]]);
    const bare = toDrafts(parseText(`Ann,${A},1,200\nBo,${B},500`), guess(parseText(`Ann,${A},1,200\nBo,${B},500`)));
    expect(bare.map((d) => d.amount)).toEqual(["1,200?", "500"]);
    expect(problems(bare)[0]?.field).toBe("amount");
  });
  it("updates someone who is already listed instead of adding them twice", () => {
    const list = merge([draft({ name: "Ann", wallet: A, amount: "5" }), draft()], [draft({ wallet: A.toLowerCase(), amount: "7" }), draft({ name: "Bo", wallet: B })]);
    expect(list.map((d) => [d.name, d.wallet, d.amount])).toEqual([["Ann", A, "7"], ["Bo", B, ""]]);
  });
});

describe("paydays and papers", () => {
  const now = Date.UTC(2027, 0, 1, 15) / 1000;
  it("accepts only dates the contract accepts", () => {
    expect(dateProblem(0, "", now)).toBeUndefined();
    expect(dateProblem(3, "2027-01-28", now)).toBeUndefined();
    expect(dateProblem(1, "2027-01-30", now)).toBeUndefined();
    expect(dateProblem(3, "2027-01-30", now)).toMatch(/1 to 28/);
    expect(dateProblem(3, "2027-01-01", now)).toMatch(/later/);
    expect(dateProblem(1, "2028-06-01", now)).toMatch(/year/);
    expect(dateProblem(1, "", now)).toMatch(/Choose/);
  });
  it("steps from one payday to the next like the contract does", () => {
    expect(following(toTime("2027-01-28"), 3)).toBe(toTime("2027-02-28"));
    expect(following(toTime("2027-12-15"), 3)).toBe(toTime("2028-01-15"));
    expect(following(toTime("2027-02-25"), 2)).toBe(toTime("2027-03-11"));
  });
  it("makes a calendar reminder, a payslip and a sheet that can't run code", () => {
    expect(calendar(4n, toTime("2027-01-28"), 3, "https://x.test/payroll")).toContain("DTSTART:20270128T120000Z\r\nDTEND:20270128T123000Z\r\nRRULE:FREQ=MONTHLY\r\n");
    const html = payslip({ name: "<script>alert(1)</script>", to: A, from: B, run: 3, at: now, due: 5_000_000n, paid: 5_000_000n, unit: "cUSDC", id: 1n, contract: C });
    expect(html).not.toContain("<script>"); expect(html).toContain("5.00 cUSDC");
    const csv = runCsv([{ name: "=1+1", wallet: A, run: 3, at: now, due: 5_500_000n, paid: undefined }], "cUSDC");
    expect(csv).toContain(`"'=1+1","${A}","3","2027-01-01 15:00","5.5","not available","cUSDC"`);
  });
});

describe("joining by link", () => {
  const key = privateKeyToAccount(`0x${"11".repeat(32)}`), to = { name: "Zoë Test", wallet: key.address, admin: A as `0x${string}`, day: "2027-01-01" };
  it("carries a signed name and wallet both ways", async () => {
    const r = { ...to, sig: await key.signMessage({ message: message(to) }) }, link = replyLink("https://x.test", r);
    expect(link).toMatch(/^https:\/\/x\.test\/payroll#join=[\w-]+$/);
    expect(readReplies(`Hi! here it is ${link} thanks`)).toEqual([r]);
    expect(fromHash(new URL(link).hash).reply).toEqual(r);
    expect(await verifyMessage({ address: r.wallet, message: message(r), signature: r.sig })).toBe(true);
    // Someone who swaps the wallet inside the link breaks the signature.
    expect(await verifyMessage({ address: B as `0x${string}`, message: message({ ...r, wallet: B as `0x${string}` }), signature: r.sig })).toBe(false);
    expect(fromHash(new URL(inviteLink("https://x.test", A)).hash)).toEqual({ invite: A, reply: undefined });
  });
  it("ignores damaged links and names that try to add lines", () => {
    expect(readReplies("join=" + "a".repeat(200))).toEqual([]);
    expect(cleanName("Ann\nWallet: 0x0")).toBe("Ann Wallet: 0x0");
    expect(readReplies(replyLink("https://x.test", { ...to, name: "Ann\nWallet: 0x0", sig: `0x${"11".repeat(65)}` }))).toEqual([]);
  });
});
