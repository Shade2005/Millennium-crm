export type ServiceKey = "STUDY" | "WORK" | "IMMIGRATION" | "VISIT";

export type LeadSource =
  | "META_AD"
  | "WHATSAPP"
  | "IG_DM"
  | "WALK_IN"
  | "REFERRAL";

export type DocumentStatus = "MISSING" | "SUBMITTED" | "VERIFIED";

export type ActivityType =
  | "NOTE"
  | "CALL"
  | "WHATSAPP"
  | "IG_DM"
  | "EMAIL"
  | "MEETING"
  | "STAGE_CHANGE"
  | "DOCUMENT"
  | "FOLLOWUP";

export type ActivityDirection = "INBOUND" | "OUTBOUND" | "INTERNAL";

export interface ServiceDefinition {
  key: ServiceKey;
  label: string;
  shortLabel: string;
  keyword: string;
  stages: string[];
  retainerStage: string;
  closedWonStages: string[];
  defaultDealAed: number;
  defaultChecklist: { label: string; required: boolean }[];
}

export const SERVICES: Record<ServiceKey, ServiceDefinition> = {
  STUDY: {
    key: "STUDY",
    label: "Study Abroad",
    shortLabel: "Study",
    keyword: "STUDY",
    stages: [
      "New Lead",
      "Contacted",
      "Counseling Done",
      "Uni Shortlist",
      "Retainer Paid",
      "Docs Collection",
      "Applied",
      "Approved",
      "Lost",
    ],
    retainerStage: "Retainer Paid",
    closedWonStages: ["Retainer Paid", "Docs Collection", "Applied", "Approved"],
    defaultDealAed: 4500,
    defaultChecklist: [
      { label: "Passport (valid 12+ months)", required: true },
      { label: "Academic Transcripts & Certificates", required: true },
      { label: "English Test (IELTS / PTE)", required: true },
      { label: "Statement of Purpose (SOP)", required: true },
      { label: "Bank Statement / Sponsor Financials", required: true },
      { label: "University Offer Letter", required: false },
      { label: "Visa Application Form", required: false },
    ],
  },
  WORK: {
    key: "WORK",
    label: "Work Abroad",
    shortLabel: "Work",
    keyword: "WORK",
    stages: [
      "New Lead",
      "Contacted",
      "Eligibility & CV",
      "Retainer Paid",
      "Interview Prep",
      "Offer & Visa",
      "Relocated",
      "Lost",
    ],
    retainerStage: "Retainer Paid",
    closedWonStages: ["Retainer Paid", "Interview Prep", "Offer & Visa", "Relocated"],
    defaultDealAed: 7500,
    defaultChecklist: [
      { label: "Passport", required: true },
      { label: "Updated International CV", required: true },
      { label: "Education & Experience Certificates", required: true },
      { label: "Police Clearance Certificate", required: true },
      { label: "Job Offer / Employer Contract", required: false },
      { label: "Medical Fitness Report", required: false },
      { label: "Work Visa Filing Form", required: false },
    ],
  },
  IMMIGRATION: {
    key: "IMMIGRATION",
    label: "Immigration & Residency",
    shortLabel: "Immigration",
    keyword: "PR",
    stages: [
      "New Lead",
      "Contacted",
      "Assessment Done",
      "Retainer Paid",
      "Doc Verification",
      "Filed",
      "Approved",
      "Lost",
    ],
    retainerStage: "Retainer Paid",
    closedWonStages: ["Retainer Paid", "Doc Verification", "Filed", "Approved"],
    defaultDealAed: 14500,
    defaultChecklist: [
      { label: "Passport & Family Passports", required: true },
      { label: "Marriage / Birth Certificates (Attested)", required: true },
      { label: "Proof of Funds / Bank Statements", required: true },
      { label: "Language Proficiency Score", required: true },
      { label: "Qualification Assessment (ECA)", required: true },
      { label: "Police Clearance", required: true },
      { label: "Application & Biometrics Receipt", required: false },
    ],
  },
  VISIT: {
    key: "VISIT",
    label: "Visit Visas",
    shortLabel: "Visit",
    keyword: "VISIT",
    stages: [
      "New Lead",
      "Contacted",
      "Risk Check",
      "Retainer Paid",
      "Docs Ready",
      "Submitted",
      "Decision",
      "Lost",
    ],
    retainerStage: "Retainer Paid",
    closedWonStages: ["Retainer Paid", "Docs Ready", "Submitted", "Decision"],
    defaultDealAed: 2200,
    defaultChecklist: [
      { label: "Passport (valid 6+ months)", required: true },
      { label: "UAE Residence Visa / Emirates ID", required: false },
      { label: "3-6 Month Bank Statement", required: true },
      { label: "NOC / Employment Letter", required: true },
      { label: "Travel Itinerary & Hotel Booking", required: true },
      { label: "Previous Travel History / Refusal Letter", required: false },
    ],
  },
};

export const SERVICE_LIST: ServiceDefinition[] = [
  SERVICES.STUDY,
  SERVICES.WORK,
  SERVICES.IMMIGRATION,
  SERVICES.VISIT,
];

// Unified 6-column sales pipeline when viewing "All Services"
export const UNIFIED_STAGES = [
  "New Lead",
  "Contacted",
  "Qualified / Assessment",
  "Retainer Paid",
  "Processing / Filed",
  "Approved / Closed",
] as const;

export function mapStageToUnified(stage: string): (typeof UNIFIED_STAGES)[number] {
  if (stage === "New Lead") return "New Lead";
  if (stage === "Contacted") return "Contacted";
  if (
    stage === "Counseling Done" ||
    stage === "Uni Shortlist" ||
    stage === "Eligibility & CV" ||
    stage === "Assessment Done" ||
    stage === "Risk Check"
  ) {
    return "Qualified / Assessment";
  }
  if (stage === "Retainer Paid") return "Retainer Paid";
  if (
    stage === "Docs Collection" ||
    stage === "Applied" ||
    stage === "Interview Prep" ||
    stage === "Offer & Visa" ||
    stage === "Doc Verification" ||
    stage === "Filed" ||
    stage === "Docs Ready" ||
    stage === "Submitted"
  ) {
    return "Processing / Filed";
  }
  return "Approved / Closed";
}

export function isRetainerOrLater(service: ServiceKey, stage: string): boolean {
  return SERVICES[service].closedWonStages.includes(stage);
}

export const SOURCE_LABELS: Record<LeadSource, string> = {
  META_AD: "Meta Lead Ad",
  WHATSAPP: "WhatsApp",
  IG_DM: "Instagram DM",
  WALK_IN: "Walk-in",
  REFERRAL: "Referral",
};

export const LANGUAGES = [
  "English",
  "Malayalam",
  "Sinhala",
  "Tamil",
  "Hindi",
  "Tagalog",
  "Nepali",
  "Arabic",
] as const;

export interface QuickReplyTemplate {
  id: string;
  title: string;
  subtitle: string;
  service: ServiceKey | "ALL";
  body: string;
}

export const QUICK_REPLY_TEMPLATES: QuickReplyTemplate[] = [
  {
    id: "study-checklist",
    title: "Study checklist",
    subtitle: "Course & scholarship intake",
    service: "STUDY",
    body: "Hi {name}, this is {advisor} from Millennium Advisory. Thanks for reaching out about {corridor} study options. Can you share your highest qualification and preferred intake month so I can send your university shortlist and scholarship checklist?",
  },
  {
    id: "work-cv-review",
    title: "Work CV review",
    subtitle: "Eligibility & job corridor",
    service: "WORK",
    body: "Hi {name}, {advisor} here from Millennium Advisory. Regarding your {corridor} work inquiry, please send your latest CV and passport copy so our team can run a quick eligibility check before booking your consultation.",
  },
  {
    id: "visit-risk-check",
    title: "Visit risk check",
    subtitle: "Refusal-proof pre-screen",
    service: "VISIT",
    body: "Hi {name}, this is {advisor} from Millennium Advisory. Before we prepare your {corridor} visit visa file, have you had any previous visa refusals, and are you currently holding a valid UAE residence visa or employment NOC?",
  },
  {
    id: "pr-eligibility",
    title: "PR eligibility",
    subtitle: "Residency & family pathway",
    service: "IMMIGRATION",
    body: "Hi {name}, {advisor} from Millennium Advisory here. For your {corridor} residency assessment, could you confirm your age, years of skilled experience, and whether family sponsorship is included?",
  },
  {
    id: "followup-nudge",
    title: "Follow-up nudge",
    subtitle: "Gentle document reminder",
    service: "ALL",
    body: "Hi {name}, checking in from Millennium Advisory on your {corridor} application. Whenever you have 10 minutes today, let me know so we can review the pending items and lock in your next step.",
  },
  {
    id: "book-office",
    title: "Book office visit",
    subtitle: "Sheikh Zayed Rd consultation",
    service: "ALL",
    body: "Hi {name}, {advisor} from Millennium Advisory. Would you prefer a quick 15-minute WhatsApp call today or an in-person consultation at our Sheikh Zayed Road office (Hilal Bin Taraf Building, Office 205)?",
  },
];

export function fillTemplate(
  templateBody: string,
  vars: { name: string; corridor: string; advisor: string }
): string {
  return templateBody
    .replaceAll("{name}", vars.name.split(" ")[0] || vars.name)
    .replaceAll("{corridor}", vars.corridor || "international")
    .replaceAll("{advisor}", vars.advisor || "your advisor");
}

export function buildWhatsAppUrl(phone: string, text?: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  const base = `https://wa.me/${digits}`;
  if (!text) return base;
  return `${base}?text=${encodeURIComponent(text)}`;
}

// Strict scope filter: exclude Millennium Startup Services / Company Formation campaigns
const STARTUP_CAMPAIGN_PATTERN =
  /company formation|freelance visa|trade license|business setup|mass company|pro service|tasheel/i;

export function isExcludedStartupCampaign(campaignName: string): boolean {
  return STARTUP_CAMPAIGN_PATTERN.test(campaignName);
}

export function classifyCampaignService(campaignName: string): ServiceKey {
  const lower = campaignName.toLowerCase();
  if (lower.includes("student") || lower.includes("study")) return "STUDY";
  if (lower.includes("visit") || lower.includes("tourist")) return "VISIT";
  if (
    lower.includes("pr") ||
    lower.includes("residency") ||
    lower.includes("immigration") ||
    lower.includes("citizenship")
  ) {
    return "IMMIGRATION";
  }
  return "WORK";
}

export function inferCorridorFromCampaign(campaignName: string): string {
  const lower = campaignName.toLowerCase();
  if (lower.includes("portugal") || lower.includes("portuga")) {
    if (lower.includes("kerala") || lower.includes("south") || lower.includes("tamil")) {
      return "IND -> PRT";
    }
    if (lower.includes("filipino")) return "PHL -> PRT";
    if (lower.includes("nepal")) return "NPL -> PRT";
    return "UAE -> PRT";
  }
  if (lower.includes("albania")) {
    if (lower.includes("kerala")) return "IND -> ALB";
    if (lower.includes("north")) return "IND -> ALB";
    return "UAE -> ALB";
  }
  if (lower.includes("dxb") || lower.includes("dubai")) {
    if (lower.includes("sl")) return "LKA -> DXB";
    if (lower.includes("ind")) return "IND -> DXB";
    return "INT -> DXB";
  }
  if (lower.includes("student")) {
    if (lower.includes("sl")) return "LKA -> DXB";
    if (lower.includes("nl")) return "NPL -> DXB";
    if (lower.includes("uae")) return "UAE -> UK";
    return "INT -> DXB";
  }
  if (lower.includes("visit")) return "UAE -> SCH";
  if (lower.includes("europe")) return "UAE -> EUR";
  return "UAE -> GBL";
}

export function inferLanguageFromCampaign(campaignName: string): string {
  const lower = campaignName.toLowerCase();
  if (lower.includes("malayalam") || lower.includes("kerala")) return "Malayalam";
  if (lower.includes("tamil")) return "Tamil";
  if (lower.includes("sinhala") || lower.includes(" sl ") || lower.endsWith(" sl")) return "Sinhala";
  if (lower.includes("filipino")) return "Tagalog";
  if (lower.includes("nepal") || lower.includes(" nl ")) return "Nepali";
  if (lower.includes("north") || lower.includes("ind")) return "Hindi";
  return "English";
}

export function formatAed(amount: number): string {
  return `AED ${Math.round(amount).toLocaleString("en-US")}`;
}

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/[^\d]/g, "");
}

export function inferDefaultsFromPhone(
  phone: string,
  service: ServiceKey
): { corridor?: string; language?: string; countryLabel?: string } | null {
  const digits = normalizePhoneDigits(phone);
  if (digits.length < 3) return null;

  const targetByService: Record<ServiceKey, string> = {
    STUDY: "UK",
    WORK: "PRT",
    IMMIGRATION: "CAN",
    VISIT: "SCH",
  };
  const target = targetByService[service];

  if (digits.startsWith("971")) {
    return { corridor: `UAE -> ${target}`, language: "English", countryLabel: "UAE (+971)" };
  }
  if (digits.startsWith("94")) {
    return {
      corridor: service === "STUDY" ? "LKA -> DXB" : `LKA -> ${target}`,
      language: "Sinhala",
      countryLabel: "Sri Lanka (+94)",
    };
  }
  if (digits.startsWith("91")) {
    return {
      corridor: service === "STUDY" ? "IND -> DXB" : `IND -> ${target}`,
      language: "Malayalam",
      countryLabel: "India (+91)",
    };
  }
  if (digits.startsWith("63")) {
    return { corridor: `PHL -> ${target}`, language: "Tagalog", countryLabel: "Philippines (+63)" };
  }
  if (digits.startsWith("977")) {
    return {
      corridor: service === "STUDY" ? "NPL -> DXB" : `NPL -> ${target}`,
      language: "Nepali",
      countryLabel: "Nepal (+977)",
    };
  }
  if (digits.startsWith("966") || digits.startsWith("974") || digits.startsWith("965") || digits.startsWith("968")) {
    return { corridor: `GCC -> ${target}`, language: "Arabic", countryLabel: "GCC" };
  }
  return null;
}
