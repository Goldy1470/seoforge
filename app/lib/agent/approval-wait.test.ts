import { describe, expect, it, vi } from "vitest";
import { waitForApprovalDecisions } from "./approval-wait";
const deps = () => ({ createToken: vi.fn().mockResolvedValue({ id: "wait-1" }), attachToken: vi.fn(), pendingIds: vi.fn().mockResolvedValue(["a1"]), completeToken: vi.fn(), waitForToken: vi.fn().mockResolvedValue({ ok: false }) });
describe("approval wait", () => {
  it("does not create a waitpoint when there are no approvals", async () => {
    const d = deps(); expect(await waitForApprovalDecisions({ approvalIds: [], deps: d })).toBe("none"); expect(d.createToken).not.toHaveBeenCalled();
  });
  it("attaches one durable token to pending approvals and leaves them pending on timeout", async () => {
    const d = deps(); expect(await waitForApprovalDecisions({ approvalIds: ["a1"], deps: d })).toBe("timeout");
    expect(d.attachToken).toHaveBeenCalledWith(["a1"], "wait-1"); expect(d.waitForToken).toHaveBeenCalledWith("wait-1"); expect(d.completeToken).not.toHaveBeenCalled();
  });
  it("completes the token if all approvals were decided during setup", async () => {
    const d = deps(); d.pendingIds.mockResolvedValue([]);
    expect(await waitForApprovalDecisions({ approvalIds: ["a1"], deps: d })).toBe("completed"); expect(d.completeToken).toHaveBeenCalledWith("wait-1");
  });
});
