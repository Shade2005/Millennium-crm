import type {
  ActivityDirection,
  ActivityType,
  DocumentStatus,
  LeadSource,
  PaymentInstallmentStatus,
  ServiceKey,
} from "@/lib/domain";

export interface AdvisorDTO {
  id: number;
  name: string;
  email: string;
  role: "admin" | "advisor" | "ops";
  title: string;
  languages: string[];
  services: ServiceKey[];
  avatarColor: string;
  active?: boolean;
  onDuty?: boolean;
}

export interface LeadSummaryDTO {
  id: number;
  fullName: string;
  phone: string;
  whatsapp: string;
  email: string;
  service: ServiceKey;
  stage: string;
  source: LeadSource;
  campaignId: number | null;
  campaignName: string;
  corridor: string;
  language: string;
  assignedAdvisorId: number | null;
  dealValueAed: number;
  retainerPaidAed: number;
  notes: string;
  firstContactedAt: string | null;
  nextFollowupAt: string | null;
  autoAssignAt?: string | null;
  createdAt: string;
  updatedAt: string;
  advisor: {
    id: number;
    name: string;
    title: string;
    avatarColor: string;
  } | null;
  docSummary: {
    total: number;
    verified: number;
    missing: number;
    expiringSoon: boolean;
  };
  activityCount: number;
  latestMessage: string;
  latestActivityAt: string;
  slaBreached: boolean;
  slaPending: boolean;
  ageMinutes: number;
  handoverPending?: boolean;
  transferredFrom?: string | null;
  transferredAt?: string | null;
  isManualUpload?: boolean;
}

export interface LeadDocumentDTO {
  id: number;
  leadId: number;
  label: string;
  required: boolean;
  status: DocumentStatus;
  expiryDate: string | null;
  notes: string;
  updatedAt: string;
}

export interface PaymentInstallmentDTO {
  id: number;
  leadId: number;
  installmentNumber: number;
  label: string;
  amountAed: number;
  dueDate: string | null;
  status: PaymentInstallmentStatus;
  paidAt: string | null;
  paymentMode: string;
  reference: string;
  markedByAdvisorId: number | null;
  markedByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityDTO {
  id: number;
  leadId: number;
  advisorId: number | null;
  advisorName: string | null;
  type: ActivityType;
  direction: ActivityDirection;
  body: string;
  createdAt: string;
}

export interface CampaignDTO {
  id: number;
  name: string;
  channel: "META_AD" | "WHATSAPP_AD" | "IG_REEL_DM" | "REFERRAL" | "WALK_IN";
  service: ServiceKey;
  corridor: string;
  language: string;
  spendAed: number;
  resultsCount: number;
  impressions: number;
  reach: number;
  periodLabel: string;
  crmLeadCount: number;
  paidRetainers: number;
  revenueAed: number;
  cplAed: number;
  roas: number;
}
