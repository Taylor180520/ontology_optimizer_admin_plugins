// Ontology Optimizer - Type Definitions

export const ENTITY_LIST = ["expert", "question", "task"] as const;
export type Entity = typeof ENTITY_LIST[number];

// Base entity interface
export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  owner?: string;
  orgId?: string;
  visibility?: "private" | "team" | "public";
  tags?: string[];
}

// Expert entity
export interface Expert extends BaseEntity {
  name: string;
  role: "admin" | "expert";
  domainTags: string[];
  dailyQuota: number;
  dailyCompleted: number;
  lastResetDate: string;
  contactChannel?: string;
  status: "active" | "inactive";
  totalAssigned: number;
  totalCompleted: number;
  totalSkipped: number;
  responseRate: number;
  avgResponseTimeHours: number;
  email: string;
  phone?: string;
  notes?: string;
}

// Question entity
export interface Question extends BaseEntity {
  title: string;
  sourceType: "structure" | "inference" | "runtime";
  businessDomain: string;
  content: string;
  options: string[];
  traceSnapshot?: object;
  ontologyId?: string;
  elementType?: "entity" | "property" | "relation";
  elementId?: string;
  elementName?: string;
  elementPath?: string;
  targetConsensus: number;
  status: "pending" | "consensus_reached" | "closed";
  finalResult?: "correct" | "error";
  consensusReachedAt?: string;
  issueSyncUrl?: string;
  syncedAt?: string;
  notes?: string;
  relatedQuestions?: string[];
}

// Task entity
export interface Task extends BaseEntity {
  questionId: string;
  expertId: string;
  assignmentStatus: "assigned" | "replied" | "skipped" | "expired";
  feedbackValue?: "correct" | "error" | "skip";
  feedbackComment?: string;
  assignedAt: string;
  assignedBy?: string;
  repliedAt?: string;
  dueAt?: string;
  expiredAt?: string;
  responseTimeHours?: number;
  notificationSent?: boolean;
  notificationSentAt?: string;
  notificationChannel?: string;
  reminderCount?: number;
  lastReminderAt?: string;
  priority?: "low" | "medium" | "high" | "critical";
  notes?: string;
}

// Consensus calculation result (dynamic, not stored)
export interface ConsensusDetail {
  total: number;
  replied: number;
  correct: number;
  error: number;
  skip: number;
  consensusPercentage: number;
  consensusReached: boolean;
  consensusResult?: "correct" | "error";
}
