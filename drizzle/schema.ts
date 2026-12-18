import { integer, sqliteTable, text, numeric } from "drizzle-orm/sqlite-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = sqliteTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: text("openId").notNull().unique(),
  name: text("name"),
  email: text("email"),
  loginMethod: text("loginMethod"),
  role: text("role", { enum: ["user", "admin"] })
    .default("user")
    .notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
  lastSignedIn: integer("lastSignedIn", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ============================================================================
// VEHICLES TABLE
// ============================================================================

export const vehicles = sqliteTable("vehicles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  plateNumber: text("plateNumber").notNull().unique(),
  driverName: text("driverName").notNull(),
  status: text("status", { enum: ["active", "inactive", "maintenance"] })
    .default("active")
    .notNull(),
  lastMaintenanceDate: integer("lastMaintenanceDate", {
    mode: "timestamp_ms",
  }),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// ============================================================================
// PARTS TABLE (INVENTORY ITEMS)
// ============================================================================

export const parts = sqliteTable("parts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  category: text("category").notNull(),
  unit: text("unit").notNull(),
  quantityAvailable: integer("quantityAvailable").default(0).notNull(),
  quantityRequired: integer("quantityRequired").default(0).notNull(),
  alertThreshold: integer("alertThreshold").default(0).notNull(),
  cost: numeric("cost", { mode: "string" }).default("0.00").notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// ============================================================================
// OPERATIONS TABLE
// ============================================================================

export const operations = sqliteTable("operations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  operationDate: integer("operationDate", { mode: "timestamp_ms" }).notNull(),
  operationType: text("operationType", {
    enum: ["addition", "consumption"],
  }).notNull(),
  vehicleId: integer("vehicleId").notNull(),
  partId: integer("partId").notNull(),
  quantity: integer("quantity").notNull(),
  driverName: text("driverName").notNull(),
  notes: text("notes"),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .default("pending")
    .notNull(),
  createdById: integer("createdById").notNull(),
  approvedById: integer("approvedById"),
  approvalDate: integer("approvalDate", { mode: "timestamp_ms" }),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// ============================================================================
// APPROVALS TABLE (MULTI-LEVEL APPROVAL WORKFLOW)
// ============================================================================

export const approvals = sqliteTable("approvals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  operationId: integer("operationId").notNull().unique(),
  requestedById: integer("requestedById").notNull(),
  firstLevelApproverId: integer("firstLevelApproverId"),
  secondLevelApproverId: integer("secondLevelApproverId"),
  firstLevelStatus: text("firstLevelStatus", {
    enum: ["pending", "approved", "rejected"],
  })
    .default("pending")
    .notNull(),
  secondLevelStatus: text("secondLevelStatus", {
    enum: ["pending", "approved", "rejected"],
  })
    .default("pending")
    .notNull(),
  firstLevelApprovalDate: integer("firstLevelApprovalDate", {
    mode: "timestamp_ms",
  }),
  secondLevelApprovalDate: integer("secondLevelApprovalDate", {
    mode: "timestamp_ms",
  }),
  rejectionReason: text("rejectionReason"),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// ============================================================================
// INVENTORY HISTORY TABLE
// ============================================================================

export const inventoryHistory = sqliteTable("inventoryHistory", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  partId: integer("partId").notNull(),
  previousQuantity: integer("previousQuantity").notNull(),
  newQuantity: integer("newQuantity").notNull(),
  changeType: text("changeType", {
    enum: ["addition", "consumption", "adjustment"],
  }).notNull(),
  operationId: integer("operationId"),
  notes: text("notes"),
  changedById: integer("changedById").notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
});

// ============================================================================
// ALERTS TABLE
// ============================================================================

export const alerts = sqliteTable("alerts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  partId: integer("partId").notNull(),
  alertType: text("alertType", {
    enum: ["low_stock", "out_of_stock", "pending_approval"],
  }).notNull(),
  message: text("message").notNull(),
  isRead: integer("isRead", { mode: "boolean" }).default(false).notNull(),
  readById: integer("readById"),
  readDate: integer("readDate", { mode: "timestamp_ms" }),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
});

// ============================================================================
// DAILY REPORTS TABLE
// ============================================================================

export const dailyReports = sqliteTable("dailyReports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  reportDate: integer("reportDate", { mode: "timestamp_ms" }).notNull(),
  totalParts: integer("totalParts").notNull(),
  lowStockParts: integer("lowStockParts").notNull(),
  totalConsumption: integer("totalConsumption").notNull(),
  totalAdditions: integer("totalAdditions").notNull(),
  totalOperations: integer("totalOperations").notNull(),
  createdById: integer("createdById").notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
});

// ============================================================================
// ROLES TABLE
// ============================================================================

export const roles = sqliteTable("roles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  isSystem: integer("isSystem", { mode: "boolean" }).default(false).notNull(), // System roles cannot be deleted
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type Role = typeof roles.$inferSelect;
export type InsertRole = typeof roles.$inferInsert;

// ============================================================================
// PERMISSIONS TABLE
// ============================================================================

export const permissions = sqliteTable("permissions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  category: text("category").notNull(), // e.g., "users", "inventory", "operations", "approvals"
  action: text("action").notNull(), // e.g., "view", "create", "edit", "delete", "approve"
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
});

export type Permission = typeof permissions.$inferSelect;
export type InsertPermission = typeof permissions.$inferInsert;

// ============================================================================
// ROLE PERMISSIONS JUNCTION TABLE
// ============================================================================

export const rolePermissions = sqliteTable("rolePermissions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roleId: integer("roleId").notNull(),
  permissionId: integer("permissionId").notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
});

export type RolePermission = typeof rolePermissions.$inferSelect;
export type InsertRolePermission = typeof rolePermissions.$inferInsert;

// ============================================================================
// USER ROLES JUNCTION TABLE
// ============================================================================

export const userRoles = sqliteTable("userRoles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull(),
  roleId: integer("roleId").notNull(),
  assignedAt: integer("assignedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  assignedById: integer("assignedById").notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
});

export type UserRole = typeof userRoles.$inferSelect;
export type InsertUserRole = typeof userRoles.$inferInsert;

// ============================================================================
// ACTIVITY LOG TABLE
// ============================================================================

export const activityLogs = sqliteTable("activityLogs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull(),
  action: text("action").notNull(), // e.g., "user_created", "role_assigned", "permission_changed"
  entityType: text("entityType").notNull(), // e.g., "user", "role", "permission"
  entityId: integer("entityId"),
  entityName: text("entityName"),
  changes: text("changes"), // JSON string of what changed
  description: text("description"),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
});

export type ActivityLog = typeof activityLogs.$inferSelect;
export type InsertActivityLog = typeof activityLogs.$inferInsert;

// ============================================================================
// MONTHLY REPORTS TABLE
// ============================================================================

export const monthlyReports = sqliteTable("monthlyReports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  totalConsumption: integer("totalConsumption").notNull(),
  totalAdditions: integer("totalAdditions").notNull(),
  totalOperations: integer("totalOperations").notNull(),
  averageDailyConsumption: numeric("averageDailyConsumption", {
    mode: "string",
  }).notNull(),
  estimatedMaintenanceCost: numeric("estimatedMaintenanceCost", {
    mode: "string",
  }).notNull(),
  createdById: integer("createdById").notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
});

// ============================================================================
// TYPE EXPORTS
// ============================================================================

export type Vehicle = typeof vehicles.$inferSelect;
export type InsertVehicle = typeof vehicles.$inferInsert;

export type Part = typeof parts.$inferSelect;
export type InsertPart = typeof parts.$inferInsert;

export type Operation = typeof operations.$inferSelect;
export type InsertOperation = typeof operations.$inferInsert;

export type Approval = typeof approvals.$inferSelect;
export type InsertApproval = typeof approvals.$inferInsert;

export type InventoryHistory = typeof inventoryHistory.$inferSelect;
export type InsertInventoryHistory = typeof inventoryHistory.$inferInsert;

export type Alert = typeof alerts.$inferSelect;
export type InsertAlert = typeof alerts.$inferInsert;

export type DailyReport = typeof dailyReports.$inferSelect;
export type InsertDailyReport = typeof dailyReports.$inferInsert;

export type MonthlyReport = typeof monthlyReports.$inferSelect;
export type InsertMonthlyReport = typeof monthlyReports.$inferInsert;

// ============================================================================
// CONVERSATIONS TABLE (FOR MESSAGING BETWEEN ADMIN AND USERS)
// ============================================================================

export const conversations = sqliteTable("conversations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  participantOneId: integer("participantOneId").notNull(), // Usually admin
  participantTwoId: integer("participantTwoId").notNull(), // Usually user
  subject: text("subject"),
  lastMessageDate: integer("lastMessageDate", { mode: "timestamp_ms" }),
  isActive: integer("isActive", { mode: "boolean" }).default(true).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type Conversation = typeof conversations.$inferSelect;
export type InsertConversation = typeof conversations.$inferInsert;

// ============================================================================
// MESSAGES TABLE (FOR CHAT MESSAGES)
// ============================================================================

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  conversationId: integer("conversationId").notNull(),
  senderId: integer("senderId").notNull(),
  content: text("content").notNull(),
  isRead: integer("isRead", { mode: "boolean" }).default(false).notNull(),
  readAt: integer("readAt", { mode: "timestamp_ms" }),
  attachmentUrl: text("attachmentUrl"),
  attachmentType: text("attachmentType"), // 'image', 'file', etc.
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type Message = typeof messages.$inferSelect;
export type InsertMessage = typeof messages.$inferInsert;

// ============================================================================
// NOTES TABLE (FOR MANAGER NOTES)
// ============================================================================

export const notes = sqliteTable("notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  content: text("content").notNull(),
  category: text("category", {
    enum: ["general", "warning", "important", "todo"],
  })
    .default("general")
    .notNull(),
  priority: text("priority", { enum: ["low", "medium", "high"] })
    .default("medium")
    .notNull(),
  dueDate: integer("dueDate", { mode: "timestamp_ms" }),
  isCompleted: integer("isCompleted", { mode: "boolean" })
    .default(false)
    .notNull(),
  completedAt: integer("completedAt", { mode: "timestamp_ms" }),
  relatedEntityType: text("relatedEntityType"), // 'vehicle', 'part', 'operation', 'user', etc.
  relatedEntityId: integer("relatedEntityId"), // ID of the related entity
  createdById: integer("createdById").notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type Note = typeof notes.$inferSelect;
export type InsertNote = typeof notes.$inferInsert;

// ============================================================================
// NOTE ASSIGNEES TABLE (FOR ASSIGNING NOTES TO USERS)
// ============================================================================

export const noteAssignees = sqliteTable("noteAssignees", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  noteId: integer("noteId").notNull(),
  userId: integer("userId").notNull(),
  assignedAt: integer("assignedAt", { mode: "timestamp_ms" })
    .defaultNow()
    .notNull(),
  assignedById: integer("assignedById").notNull(),
});

export type NoteAssignee = typeof noteAssignees.$inferSelect;
export type InsertNoteAssignee = typeof noteAssignees.$inferInsert;
