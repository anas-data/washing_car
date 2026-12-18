import { describe, it, expect } from "vitest";
import { appRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";
import type { User } from "../drizzle/schema";

/**
 * Authorization rules on the tRPC router. These run without a database:
 * every case below must be rejected (or resolved) before any DB access.
 */

function makeCtx(user: User | null): TrpcContext {
  return {
    user,
    req: {
      protocol: "https",
      headers: {},
      hostname: "localhost",
    } as unknown as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as unknown as TrpcContext["res"],
  };
}

const admin: User = {
  id: 1,
  openId: "admin-open-id",
  name: "Admin",
  email: "admin@example.com",
  loginMethod: "manus",
  role: "admin",
  createdAt: new Date(),
  updatedAt: new Date(),
  lastSignedIn: new Date(),
};

const regularUser: User = {
  ...admin,
  id: 2,
  openId: "user-open-id",
  name: "Regular User",
  role: "user",
};

describe("authentication required", () => {
  it("rejects unauthenticated access to protected procedures", async () => {
    const caller = appRouter.createCaller(makeCtx(null));
    await expect(caller.vehicles.list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(caller.operations.getPending()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(caller.notes.list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("keeps public procedures callable (auth.me returns null)", async () => {
    const caller = appRouter.createCaller(makeCtx(null));
    await expect(caller.auth.me()).resolves.toBeNull();
  });
});

describe("role checks", () => {
  it("blocks non-admins from deciding first-level approvals", async () => {
    const caller = appRouter.createCaller(makeCtx(regularUser));
    await expect(
      caller.approvals.approveFirstLevel({ approvalId: 1 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller.approvals.rejectFirstLevel({ approvalId: 1, reason: "no" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("blocks non-admins from deciding second-level approvals", async () => {
    const caller = appRouter.createCaller(makeCtx(regularUser));
    await expect(
      caller.approvals.approveSecondLevel({ approvalId: 1 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller.approvals.rejectSecondLevel({ approvalId: 1, reason: "no" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("blocks non-admins from setting operation status directly", async () => {
    const caller = appRouter.createCaller(makeCtx(regularUser));
    await expect(
      caller.operations.updateStatus({ id: 1, status: "approved" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("blocks non-admins from creating/deleting business records", async () => {
    const caller = appRouter.createCaller(makeCtx(regularUser));
    await expect(
      caller.vehicles.create({
        code: "V1",
        name: "Car",
        plateNumber: "ABC",
        driverName: "Someone",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.parts.delete({ id: 1 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(caller.users.list()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("reports missing approvals as NOT_FOUND for admins", async () => {
    const caller = appRouter.createCaller(makeCtx(admin));
    // No database in tests -> the approval cannot exist.
    await expect(
      caller.approvals.approveSecondLevel({ approvalId: 999_999 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("messaging IDOR guard", () => {
  it("refuses to read a conversation the caller does not belong to", async () => {
    const caller = appRouter.createCaller(makeCtx(regularUser));
    // No database -> no such conversation -> must be forbidden, not leaked.
    await expect(
      caller.messages.getConversationMessages({ conversationId: 999_999_991 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses to post into a conversation the caller does not belong to", async () => {
    const caller = appRouter.createCaller(makeCtx(regularUser));
    await expect(
      caller.messages.sendMessage({
        conversationId: 999_999_991,
        content: "hello",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses to mark messages in a foreign conversation as read", async () => {
    const caller = appRouter.createCaller(makeCtx(regularUser));
    await expect(
      caller.messages.markAsRead({ messageId: 999_999_991 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
