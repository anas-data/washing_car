import { eq, and, like, desc, asc, gte, lte, or, ne, count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { createClient } from "@libsql/client";
import {
  InsertUser,
  users,
  vehicles,
  parts,
  operations,
  approvals,
  inventoryHistory,
  alerts,
  dailyReports,
  monthlyReports,
  conversations,
  messages,
  notes,
  noteAssignees,
  type InsertVehicle,
  type InsertPart,
  type InsertOperation,
  type InsertApproval,
  type InsertInventoryHistory,
  type InsertAlert,
  type InsertDailyReport,
  type InsertMonthlyReport,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const client = createClient({ url: process.env.DATABASE_URL });
      _db = drizzle(client);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onConflictDoUpdate({
      target: users.openId,
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db
    .select()
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

// ============================================================================
// CONVERSATIONS & MESSAGES
// ============================================================================

export async function createConversation(data: {
  participantOneId: number;
  participantTwoId: number;
  subject?: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Check if conversation already exists
  const existing = await db
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.participantOneId, data.participantOneId),
        eq(conversations.participantTwoId, data.participantTwoId),
      ),
    )
    .limit(1);

  if (existing.length > 0) {
    return existing[0].id;
  }

  const [result] = await db.insert(conversations).values(data).returning();
  return result.id;
}

export async function getConversationById(conversationId: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .then((r) => r[0]);
}

export async function getUserConversations(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(conversations)
    .where(
      or(
        eq(conversations.participantOneId, userId),
        eq(conversations.participantTwoId, userId),
      ),
    )
    .orderBy(desc(conversations.lastMessageDate));
}

export async function createMessage(data: {
  conversationId: number;
  senderId: number;
  content: string;
  attachmentUrl?: string;
  attachmentType?: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Create message and capture its id atomically (avoids the
  // insert-then-select-latest race under concurrent sends)
  const [result] = await db.insert(messages).values(data).returning();

  // Update conversation's lastMessageDate
  await db
    .update(conversations)
    .set({ lastMessageDate: new Date() })
    .where(eq(conversations.id, data.conversationId));

  return result.id;
}

export async function getConversationMessages(conversationId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt));
}

export async function getMessageById(messageId: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1)
    .then((rows) => rows[0] ?? null);
}

export async function markMessageAsRead(messageId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(messages)
    .set({ isRead: true, readAt: new Date() })
    .where(eq(messages.id, messageId));
}

export async function getUnreadMessageCount(userId: number) {
  const db = await getDb();
  if (!db) return 0;

  const result = await db
    .select({ count: count() })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .where(
      and(
        eq(messages.isRead, false),
        or(
          eq(conversations.participantOneId, userId),
          eq(conversations.participantTwoId, userId),
        ),
        ne(messages.senderId, userId),
      ),
    );

  return result[0]?.count || 0;
}

// ============================================================================
// NOTES
// ============================================================================

export async function createNote(data: {
  title: string;
  content: string;
  category: "general" | "warning" | "important" | "todo";
  priority: "low" | "medium" | "high";
  dueDate?: Date;
  relatedEntityType?: string;
  relatedEntityId?: number;
  createdById: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(notes).values(data).returning();
  return result.id;
}

export async function getNoteById(noteId: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(notes)
    .where(eq(notes.id, noteId))
    .then((r) => r[0]);
}

export async function getAllNotes() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(notes).orderBy(desc(notes.createdAt));
}

export async function updateNote(
  noteId: number,
  data: Partial<{
    title: string;
    content: string;
    category: "general" | "warning" | "important" | "todo";
    priority: "low" | "medium" | "high";
    dueDate: Date | null;
    isCompleted: boolean;
    completedAt: Date | null;
  }>,
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(notes).set(data).where(eq(notes.id, noteId));
}

export async function deleteNote(noteId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Delete assignees first
  await db.delete(noteAssignees).where(eq(noteAssignees.noteId, noteId));
  // Delete note
  await db.delete(notes).where(eq(notes.id, noteId));
}

export async function assignNoteToUser(
  noteId: number,
  userId: number,
  assignedById: number,
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.insert(noteAssignees).values({
    noteId,
    userId,
    assignedById,
  });
}

export async function getNoteAssignees(noteId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(noteAssignees)
    .where(eq(noteAssignees.noteId, noteId));
}

export async function getUserAssignedNotes(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const result = await db
    .select()
    .from(notes)
    .innerJoin(noteAssignees, eq(notes.id, noteAssignees.noteId))
    .where(eq(noteAssignees.userId, userId))
    .orderBy(desc(notes.dueDate));
  return result.map((r) => r.notes);
}

// ============================================================================
// USERS
// ============================================================================

export async function getUserById(userId: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .then((r) => r[0]);
}

export async function getAllUsers() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(users).orderBy(desc(users.createdAt));
}

export async function updateUserRole(userId: number, role: "admin" | "user") {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ role }).where(eq(users.id, userId));
}

// ============================================================================
// VEHICLES
// ============================================================================

export async function createVehicle(data: InsertVehicle) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(vehicles).values(data).returning();
  return result.id;
}

export async function getVehicleById(vehicleId: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(vehicles)
    .where(eq(vehicles.id, vehicleId))
    .then((r) => r[0]);
}

export async function getAllVehicles() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(vehicles).orderBy(desc(vehicles.createdAt));
}

export async function searchVehicles(query: string) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(vehicles)
    .where(
      or(
        like(vehicles.code, `%${query}%`),
        like(vehicles.name, `%${query}%`),
        like(vehicles.plateNumber, `%${query}%`),
        like(vehicles.driverName, `%${query}%`),
      ),
    )
    .orderBy(desc(vehicles.createdAt));
}

export async function updateVehicle(
  vehicleId: number,
  data: Partial<InsertVehicle>,
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(vehicles).set(data).where(eq(vehicles.id, vehicleId));
}

export async function deleteVehicle(vehicleId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(vehicles).where(eq(vehicles.id, vehicleId));
}

// ============================================================================
// PARTS (INVENTORY)
// ============================================================================

export async function createPart(data: InsertPart) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(parts).values(data).returning();
  return result.id;
}

export async function getPartById(partId: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(parts)
    .where(eq(parts.id, partId))
    .then((r) => r[0]);
}

export async function getAllParts() {
  const db = await getDb();
  if (!db) return [];
  return await db.select().from(parts).orderBy(desc(parts.createdAt));
}

export async function searchParts(query: string) {
  const db = await getDb();
  if (!db) return [];
  return await db
    .select()
    .from(parts)
    .where(
      or(
        like(parts.code, `%${query}%`),
        like(parts.name, `%${query}%`),
        like(parts.description, `%${query}%`),
      ),
    )
    .orderBy(desc(parts.createdAt));
}

export async function getPartsByCategory(category: string) {
  const db = await getDb();
  if (!db) return [];
  return await db
    .select()
    .from(parts)
    .where(eq(parts.category, category))
    .orderBy(desc(parts.createdAt));
}

export async function getLowStockParts() {
  const db = await getDb();
  if (!db) return [];
  return await db
    .select()
    .from(parts)
    .where(gte(parts.alertThreshold, parts.quantityAvailable))
    .orderBy(asc(parts.quantityAvailable));
}

export async function updatePart(partId: number, data: Partial<InsertPart>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(parts).set(data).where(eq(parts.id, partId));
}

export async function deletePart(partId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(parts).where(eq(parts.id, partId));
}

// ============================================================================
// OPERATIONS
// ============================================================================

export async function createOperation(data: InsertOperation) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(operations).values(data).returning();
  return result.id;
}

export async function getOperationById(operationId: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(operations)
    .where(eq(operations.id, operationId))
    .then((r) => r[0]);
}

export async function getAllOperations() {
  const db = await getDb();
  if (!db) return [];
  return await db
    .select()
    .from(operations)
    .orderBy(desc(operations.operationDate));
}

export async function getPendingOperations() {
  const db = await getDb();
  if (!db) return [];
  return await db
    .select()
    .from(operations)
    .where(eq(operations.status, "pending"))
    .orderBy(desc(operations.operationDate));
}

export async function getOperationsByVehicle(vehicleId: number) {
  const db = await getDb();
  if (!db) return [];
  return await db
    .select()
    .from(operations)
    .where(eq(operations.vehicleId, vehicleId))
    .orderBy(desc(operations.operationDate));
}

export async function getOperationsByPart(partId: number) {
  const db = await getDb();
  if (!db) return [];
  return await db
    .select()
    .from(operations)
    .where(eq(operations.partId, partId))
    .orderBy(desc(operations.operationDate));
}

export async function updateOperationStatus(
  operationId: number,
  status: "pending" | "approved" | "rejected",
  approvedById?: number,
  approvalDate?: Date,
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(operations)
    .set({
      status,
      approvedById: approvedById || undefined,
      approvalDate: approvalDate || undefined,
    })
    .where(eq(operations.id, operationId));
}

/**
 * Apply (or reverse, when `reverse` is true) the stock effect of an operation
 * on its part and record the change in inventoryHistory.
 */
async function applyOperationStock(
  operation: NonNullable<Awaited<ReturnType<typeof getOperationById>>>,
  changedById: number,
  reverse = false,
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const part = await getPartById(operation.partId);
  if (!part) return;

  const direction = operation.operationType === "addition" ? 1 : -1;
  const delta = direction * operation.quantity * (reverse ? -1 : 1);
  const previous = Number(part.quantityAvailable);
  // Stock is never negative: clamp and record the actual applied change.
  const next = Math.max(0, previous + delta);

  await db
    .update(parts)
    .set({ quantityAvailable: next })
    .where(eq(parts.id, part.id));

  await db.insert(inventoryHistory).values({
    partId: part.id,
    previousQuantity: previous,
    newQuantity: next,
    changeType: reverse ? "adjustment" : operation.operationType,
    operationId: operation.id,
    notes: reverse
      ? `Reversal for ${operation.code}`
      : `Auto-applied on approval of ${operation.code}`,
    changedById,
  });
}

/**
 * Move an operation to approved/rejected exactly once (atomic guard), keep the
 * linked approval row in sync, and apply/reverse the stock effect.
 *
 * Returns false when the operation was already in the target status, which
 * also prevents double stock application under concurrent decisions.
 */
export async function decideOperationStatus(
  operationId: number,
  status: "approved" | "rejected",
  decidedById: number,
): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const operation = await getOperationById(operationId);
  if (!operation || operation.status === status) return false;

  const result = await db
    .update(operations)
    .set({
      status,
      approvedById: status === "approved" ? decidedById : undefined,
      approvalDate: new Date(),
    })
    .where(and(eq(operations.id, operationId), ne(operations.status, status)));

  if (!result.rowsAffected) return false;

  // Keep the approval record consistent with the operation decision.
  const approval = await getApprovalByOperationId(operationId);
  if (approval) {
    const decidedAt = new Date();
    await db
      .update(approvals)
      .set(
        status === "approved"
          ? {
              firstLevelStatus: "approved" as const,
              secondLevelStatus: "approved" as const,
              firstLevelApproverId:
                approval.firstLevelApproverId ?? decidedById,
              secondLevelApproverId: decidedById,
              firstLevelApprovalDate:
                approval.firstLevelApprovalDate ?? decidedAt,
              secondLevelApprovalDate: decidedAt,
            }
          : {
              // Rejecting ends the flow: any still-pending level becomes rejected.
              // (rejectionReason is left to the caller that knows the reason)
              firstLevelStatus:
                approval.firstLevelStatus === "pending"
                  ? ("rejected" as const)
                  : approval.firstLevelStatus,
              secondLevelStatus:
                approval.secondLevelStatus === "pending"
                  ? ("rejected" as const)
                  : approval.secondLevelStatus,
            },
      )
      .where(eq(approvals.id, approval.id));
  }

  if (status === "approved") {
    await applyOperationStock(operation, decidedById);
  } else if (operation.status === "approved") {
    // Admin correction: approved -> rejected must give the stock back.
    await applyOperationStock(operation, decidedById, true);
  }

  return true;
}

// ============================================================================
// APPROVALS
// ============================================================================

export async function createApproval(data: InsertApproval) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(approvals).values(data).returning();
  return result.id;
}

export async function getApprovalByOperationId(operationId: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(approvals)
    .where(eq(approvals.operationId, operationId))
    .then((r) => r[0]);
}

export async function getPendingApprovalsForUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(approvals)
    .where(
      or(
        and(
          eq(approvals.firstLevelApproverId, userId),
          eq(approvals.firstLevelStatus, "pending"),
        ),
        and(
          eq(approvals.secondLevelApproverId, userId),
          eq(approvals.secondLevelStatus, "pending"),
        ),
      ),
    )
    .orderBy(desc(approvals.createdAt));
}

/**
 * Admins oversee the whole two-level flow: return every approval that still
 * has a pending level (either waiting for first- or second-level review).
 */
export async function getPendingApprovalsForAdmin() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(approvals)
    .where(
      or(
        eq(approvals.firstLevelStatus, "pending"),
        eq(approvals.secondLevelStatus, "pending"),
      ),
    )
    .orderBy(desc(approvals.createdAt));
}

/**
 * Decide the first approval level. The WHERE clause only matches a still-pending
 * level, so concurrent/repeat decisions return `changed = false` instead of
 * overwriting an earlier decision. Returns whether this call made the change.
 */
export async function updateApprovalFirstLevel(
  approvalId: number,
  status: "pending" | "approved" | "rejected",
  approvalDate: Date,
  rejectionReason?: string,
  approverId?: number,
): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db
    .update(approvals)
    .set({
      firstLevelStatus: status,
      firstLevelApprovalDate: approvalDate,
      rejectionReason: rejectionReason || undefined,
      ...(approverId !== undefined ? { firstLevelApproverId: approverId } : {}),
    })
    .where(
      and(
        eq(approvals.id, approvalId),
        eq(approvals.firstLevelStatus, "pending"),
      ),
    );
  return result.rowsAffected > 0;
}

/** Atomic second-level decision; see updateApprovalFirstLevel. */
export async function updateApprovalSecondLevel(
  approvalId: number,
  status: "pending" | "approved" | "rejected",
  approvalDate: Date,
  rejectionReason?: string,
  approverId?: number,
): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db
    .update(approvals)
    .set({
      secondLevelStatus: status,
      secondLevelApprovalDate: approvalDate,
      rejectionReason: rejectionReason || undefined,
      ...(approverId !== undefined
        ? { secondLevelApproverId: approverId }
        : {}),
    })
    .where(
      and(
        eq(approvals.id, approvalId),
        eq(approvals.secondLevelStatus, "pending"),
      ),
    );
  return result.rowsAffected > 0;
}

export async function getApprovalById(approvalId: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(approvals)
    .where(eq(approvals.id, approvalId))
    .limit(1)
    .then((rows) => rows[0] ?? null);
}

// ============================================================================
// INVENTORY HISTORY
// ============================================================================

export async function createInventoryHistory(data: InsertInventoryHistory) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(inventoryHistory).values(data).returning();
  return result.id;
}

export async function getInventoryHistoryByPart(partId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(inventoryHistory)
    .where(eq(inventoryHistory.partId, partId))
    .orderBy(desc(inventoryHistory.createdAt));
}

// ============================================================================
// ALERTS
// ============================================================================

export async function createAlert(data: InsertAlert) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(alerts).values(data).returning();
  return result.id;
}

export async function getUnreadAlerts() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(alerts)
    .where(eq(alerts.isRead, false))
    .orderBy(desc(alerts.createdAt));
}

export async function getAllAlerts() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(alerts).orderBy(desc(alerts.createdAt));
}

export async function markAlertAsRead(alertId: number, userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(alerts)
    .set({
      isRead: true,
      readById: userId,
      readDate: new Date(),
    })
    .where(eq(alerts.id, alertId));
}

// ============================================================================
// DAILY REPORTS
// ============================================================================

export async function createDailyReport(data: InsertDailyReport) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(dailyReports).values(data).returning();
  return result.id;
}

export async function getDailyReport(reportDate: Date) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(dailyReports)
    .where(eq(dailyReports.reportDate, reportDate))
    .then((r) => r[0]);
}

export async function getDailyReports(startDate: Date, endDate: Date) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(dailyReports)
    .where(
      and(
        gte(dailyReports.reportDate, startDate),
        lte(dailyReports.reportDate, endDate),
      ),
    )
    .orderBy(desc(dailyReports.reportDate));
}

// ============================================================================
// MONTHLY REPORTS
// ============================================================================

export async function createMonthlyReport(data: InsertMonthlyReport) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.insert(monthlyReports).values(data).returning();
  return result.id;
}

export async function getMonthlyReport(year: number, month: number) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(monthlyReports)
    .where(and(eq(monthlyReports.year, year), eq(monthlyReports.month, month)))
    .then((r) => r[0]);
}

export async function getMonthlyReports(year: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(monthlyReports)
    .where(eq(monthlyReports.year, year))
    .orderBy(asc(monthlyReports.month));
}
