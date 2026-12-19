export type ServiceKey = "STUDY" | "WORK" | "IMMIGRATION" | "VISIT";

export type LeadSource =
  | "META_AD"
  | "WHATSAPP"
  | "IG_DM"
  | "WALK_IN"
  | "REFERRAL";

export type DocumentStatus =
  | "PENDING"
  | "REQUESTED"
  | "RECEIVED"
  | "VERIFIED"
  | "REJECTED"
  | "MISSING"
  | "SUBMITTED";

export type CanonicalDocumentStatus =
  | "PENDING"
  | "REQUESTED"
  | "RECEIVED"
  | "VERIFIED"
  | "REJECTED";

export function normalizeDocumentStatus(status: string): CanonicalDocumentStatus {
  const s = (status || "").toUpperCase();
  if (s === "REQUESTED") return "REQUESTED";
  if (s === "RECEIVED" || s === "SUBMITTED") return "RECEIVED";
  if (s === "VERIFIED") return "VERIFIED";
  if (s === "REJECTED") return "REJECTED";
  return "PENDING";
}

export const DOCUMENT_STATUS_OPTIONS: {
  value: CanonicalDocumentStatus;
  label: string;
  dotColor: string;
}[] = [
  { value: "PENDING", label: "Pending", dotColor: "#7c7970" },
  { value: "REQUESTED", label: "Requested", dotColor: "#2563eb" },
  { value: "RECEIVED", label: "Received", dotColor: "#b45309" },
  { value: "VERIFIED", label: "Verified", dotColor: "#15803d" },
  { value: "REJECTED", label: "Re-upload needed", dotColor: "#dc2626" },
];

export type PaymentInstallmentStatus = "PENDING" | "PAID";

export const PAYMENT_MODES = [
  "Bank Transfer",
  "Card",
  "Cash",
  "Payment Link",
] as const;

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

// Canonical 7-stage pipeline used across Kanban boards and stage dropdowns
export const UNIFIED_STAGES = [
  "New Lead",
  "Contacted",
  "Qualified / Assessment",
  "Retainer Paid",
  "Processing / Filed",
  "Approved / Closed",
  "Lost",
] as const;

const CANONICAL_STAGES: string[] = [...UNIFIED_STAGES];
const CANONICAL_WON_STAGES: string[] = [
  "Retainer Paid",
  "Processing / Filed",
  "Approved / Closed",
];

export const SERVICES: Record<ServiceKey, ServiceDefinition> = {
  STUDY: {
    key: "STUDY",
    label: "Study Abroad",
    shortLabel: "Study",
    keyword: "STUDY",
    stages: CANONICAL_STAGES,
    retainerStage: "Retainer Paid",
    closedWonStages: CANONICAL_WON_STAGES,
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
    stages: CANONICAL_STAGES,
    retainerStage: "Retainer Paid",
    closedWonStages: CANONICAL_WON_STAGES,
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
    stages: CANONICAL_STAGES,
    retainerStage: "Retainer Paid",
    closedWonStages: CANONICAL_WON_STAGES,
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
    stages: CANONICAL_STAGES,
    retainerStage: "Retainer Paid",
    closedWonStages: CANONICAL_WON_STAGES,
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

export function mapStageToUnified(stage: string): (typeof UNIFIED_STAGES)[number] {
  if (stage === "New Lead") return "New Lead";
  if (stage === "Contacted") return "Contacted";
  if (stage === "Lost") return "Lost";
  if (
    stage === "Qualified / Assessment" ||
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
    stage === "Processing / Filed" ||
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

export function isClosedStage(stage?: string | null): boolean {
  return stage === "Approved / Closed" || stage === "Lost";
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
  "Arabic",
  "Malayalam",
  "Tamil",
  "Gujarati",
  "Sinhala",
  "Nepali",
  "Filipino",
  "Hindi",
  "Punjabi",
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
  if (lower.includes("arabic") || lower.includes("gcc") || lower.includes("uae")) return "Arabic";
  if (lower.includes("malayalam") || lower.includes("kerala")) return "Malayalam";
  if (lower.includes("tamil")) return "Tamil";
  if (lower.includes("gujarat")) return "Gujarati";
  if (lower.includes("sinhala") || lower.includes("shingla") || lower.includes(" sl ") || lower.endsWith(" sl")) return "Sinhala";
  if (lower.includes("filipino") || lower.includes("tagalog")) return "Filipino";
  if (lower.includes("nepal") || lower.includes(" nl ")) return "Nepali";
  if (lower.includes("punjabi") || lower.includes("punjab")) return "Punjabi";
  if (lower.includes("north") || lower.includes("ind")) return "Hindi";
  return "Hindi";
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
    return { corridor: `UAE -> ${target}`, language: "Arabic", countryLabel: "UAE (+971)" };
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
    return { corridor: `PHL -> ${target}`, language: "Filipino", countryLabel: "Philippines (+63)" };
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

export function normalizeMetaLanguage(raw?: string | null): string {
  const cleaned = (raw || "").trim().toLowerCase();
  if (!cleaned) return "";
  if (cleaned.includes("malayalam")) return "Malayalam";
  if (cleaned.includes("tamil")) return "Tamil";
  if (cleaned.includes("nepali")) return "Nepali";
  if (cleaned.includes("filipino") || cleaned.includes("tagalog")) return "Filipino";
  if (cleaned.includes("punjabi")) return "Punjabi";
  if (cleaned.includes("gujarati")) return "Gujarati";
  if (cleaned.includes("hindi")) return "Hindi";
  if (cleaned.includes("sinhala") || cleaned.includes("shingla")) return "Sinhala";
  if (cleaned.includes("arabic")) return "Arabic";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function mapOriginCode(raw: string): string {
  const v = raw.toLowerCase();
  if (!v) return "";
  if (v.includes("united_arab_emirates") || v.includes("uae") || v.includes("dubai") || v.includes("emirates")) return "UAE";
  if (v.includes("india") || v.includes("kerala") || v.includes("punjab") || v.includes("gujarat") || v.includes("tamil")) return "IND";
  if (v.includes("nepal")) return "NPL";
  if (v.includes("philippines")) return "PHL";
  if (v.includes("sri_lanka") || v.includes("srilanka")) return "LKA";
  if (v.includes("other")) return "INT";
  return "";
}

function mapDestinationCode(raw: string): string {
  const v = raw.toLowerCase();
  if (!v || v.includes("not_sure") || v.includes("recommend") || v.includes("recommed")) return "";
  if (v.includes("portugal")) return "PRT";
  if (v.includes("albania")) return "ALB";
  if (v.includes("dubai") || v.includes("uae")) return "DXB";
  if (v.includes("canada")) return "CAN";
  if (v.includes("uk") || v.includes("united_kingdom")) return "UK";
  if (v.includes("europe")) return "EUR";
  return "";
}

export function inferCorridorFromFormAnswers(
  livingRaw: string,
  destinationRaw: string,
  campaignName: string,
  fallbackCorridor?: string
): string {
  const campaignCorridor = inferCorridorFromCampaign(campaignName);
  const [campOrigin, campDest] = campaignCorridor.split("->").map((s) => s.trim());

  const origin = mapOriginCode(livingRaw) || campOrigin || "UAE";
  const dest = mapDestinationCode(destinationRaw) || campDest || "GBL";

  if (!mapOriginCode(livingRaw) && !mapDestinationCode(destinationRaw) && fallbackCorridor) {
    return fallbackCorridor;
  }
  return `${origin} -> ${dest}`;
}

const IGNORED_META_FORM_KEYS = new Set([
  "full_name",
  "name",
  "first_name",
  "last_name",
  "phone_number",
  "whatsapp_number",
  "phone",
  "mobile",
  "email",
  "work_email",
  "id",
  "created_time",
  "ad_id",
  "adset_id",
  "adset_name",
  "campaign_id",
  "campaign_name",
  "form_id",
  "form_name",
  "is_organic",
  "platform",
  "lead_status",
  "notes",
  "service",
  "source",
  "corridor",
  "language",
]);

function formatFormQuestionLabel(key: string): string {
  const k = key.toLowerCase();
  if (k.includes("currently_living") || k === "country") return "Living in";
  if (k.includes("destination")) return "Destination";
  if (k.includes("language")) return "Language";
  if (k.includes("passport") || k.includes("experience")) return "Passport & Exp";
  if (k.includes("which_job")) return "Role sought";
  if (k === "current_job") return "Current job";
  if (k === "current_salary") return "Current salary";
  return key
    .replace(/\?+$/, "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatFormAnswerValue(val: string): string {
  const cleaned = val.replaceAll("_", " ").trim();
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function buildMetaFormNotesAndMessage(
  entries: { key: string; value: string }[],
  meta: { campaignName: string; adName?: string; platform?: string; baseNotes?: string }
): { notes: string; initialMessage: string } {
  const parts: string[] = [];
  if (meta.baseNotes?.trim()) parts.push(meta.baseNotes.trim());
  if (meta.adName?.trim()) parts.push(`Ad/Hook: ${meta.adName.trim()}`);

  const qaLines: string[] = [];
  for (const { key, value } of entries) {
    const cleanKey = key.trim().toLowerCase();
    const cleanVal = formatFormAnswerValue(value);
    if (!cleanKey || !cleanVal || IGNORED_META_FORM_KEYS.has(cleanKey)) continue;
    const label = formatFormQuestionLabel(cleanKey);
    const entry = `${label}: ${cleanVal}`;
    parts.push(entry);
    qaLines.push(entry);
  }

  if (meta.platform?.trim()) {
    parts.push(`Platform: ${meta.platform.trim().toUpperCase()}`);
  }

  const notes = parts.join(" | ");
  const header = meta.adName?.trim()
    ? `Meta Lead Form (${meta.campaignName} · ${meta.adName.trim()})`
    : `Meta Lead Form (${meta.campaignName})`;
  const initialMessage =
    qaLines.length > 0 ? `${header} — ${qaLines.join(" | ")}` : `${header}.`;

  return { notes, initialMessage };
}

/**
 * Returns true for system-generated internal/routing/import activity entries
 * (advisorId === null) that should only be visible to admins.
 */
export function isSystemInternalActivity(act: {
  advisorId: number | null;
  body?: string | null;
}): boolean {
  if (act.advisorId === null) return true;
  const body = (act.body || "").trim();
  return /^(Auto-assigned to |45s routing window|Meta Lead Form \(|Submitted Meta Lead Ad|Imported from Meta Lead Form|Lead captured via )/i.test(
    body
  );
}

const METADATA_NOISE_EXACT = new Set([
  // Countries & nationalities
  "india", "indian", "pakistan", "pakistani", "pakstian", "philippines", "philippine",
  "filipino", "filipina", "nepal", "nepali", "nepalese", "bangladesh", "bangladeshi",
  "sri lanka", "srilanka", "sri lankan", "srilankan", "uae", "united arab emirates",
  "emirates", "dubai", "sharjah", "ajman", "abu dhabi", "abudhabi", "al ain", "alain",
  "fujairah", "ras al khaimah", "ras al khaima", "rak", "umm al quwain", "uaq",
  "qatar", "oman", "kuwait", "bahrain", "saudi", "saudi arabia", "ksa",
  "egypt", "egyptian", "nigeria", "nigerian", "kenya", "kenyan", "uganda", "ugandan",
  "ghana", "ghanaian", "cameroon", "cameroun", "cameroonian", "ethiopia", "ethiopian",
  "morocco", "moroccan", "sudan", "sudanese", "zimbabwe", "south africa", "tanzania",
  "rwanda", "zambia", "malawi", "tunisia", "algeria", "afghanistan", "iran", "iraq",
  "jordan", "lebanon", "syria", "yemen", "singapore", "malaysia", "indonesia",
  "vietnam", "thailand", "myanmar", "china", "russia", "ukraine", "uk", "usa",
  "canada", "australia", "poland", "germany", "europe", "malta", "romania",
  "croatia", "hungary", "lithuania", "latvia", "luxembourg", "ireland", "italy",
  "france", "spain", "netherlands", "sweden", "norway", "new zealand",
  // Indian / regional states & major cities
  "kerala", "bengal", "west bengal", "tamil nadu", "tamilnadu", "karnataka",
  "maharashtra", "gujarat", "gujrat", "punjab", "haryana", "rajasthan", "bihar",
  "jharkhand", "odisha", "orissa", "assam", "goa", "kashmir", "jammu",
  "jammu and kashmir", "himachal", "himachal pradesh", "uttarakhand",
  "uttar pradesh", "madhya pradesh", "chhattisgarh", "telangana", "andhra",
  "andhra pradesh", "manipur", "meghalaya", "mizoram", "nagaland", "sikkim",
  "tripura", "arunachal", "arunachal pradesh", "pondicherry", "puducherry",
  "delhi", "new delhi", "mumbai", "navi mumbai", "pune", "nagpur", "thane",
  "kolkata", "calcutta", "chennai", "bangalore", "bengaluru", "hyderabad",
  "kochi", "cochin", "kozhikode", "calicut", "thrissur", "trivandrum",
  "thiruvananthapuram", "kannur", "kottayam", "kollam", "malappuram",
  "palakkad", "alappuzha", "ernakulam", "kasaragod", "wayanad", "idukki",
  "pathanamthitta", "ahmedabad", "surat", "vadodara", "rajkot", "jaipur",
  "jodhpur", "udaipur", "lucknow", "kanpur", "varanasi", "agra", "noida",
  "ghaziabad", "gurgaon", "gurugram", "faridabad", "chandigarh", "amritsar",
  "ludhiana", "jalandhar", "patiala", "patna", "ranchi", "bhubaneswar",
  "guwahati", "indore", "bhopal", "jabalpur", "coimbatore", "madurai",
  "trichy", "salem", "vellore", "mysore", "mangalore", "udupi",
  "visakhapatnam", "vizag", "vijayawada", "warangal", "deira", "bur dubai",
  "karama", "al quoz", "jebel ali", "sonapur", "al nahda", "muwaileh", "rolla",
  "karachi", "lahore", "islamabad", "rawalpindi", "faisalabad", "multan",
  "peshawar", "quetta", "sialkot", "gujranwala", "sargodha", "kathmandu",
  "pokhara", "lalitpur", "biratnagar", "butwal", "janakpur", "surkhet",
  "bharatpur", "dhaka", "chittagong", "sylhet", "manila", "cebu", "davao",
  "colombo", "kandy", "galle", "kabul", "aligarh", "wardha", "kakinada",
  "meerut", "auraiya", "kupwara", "mandsaur", "puri", "nizamabad", "latur",
  "nagaon", "lahan", "tokha", "ramban", "sullia", "amroha",
  // Languages
  "english", "hindi", "punjabi", "gujarati", "malayalam", "tamil", "telugu",
  "kannada", "marathi", "bengali", "urdu", "arabic", "tagalog", "sinhala",
  "french", "hindi/punjabi/gujarati", "hindi / punjabi / gujarati",
  "hindi/urdu", "english/hindi", "english/malayalam", "english/tamil",
  // Generic empty/noise tokens
  "n/a", "na", "nil", "none", "null", "undefined", "-", "--", ".", "..",
  "male", "female", "yes", "no", "csv lead", "sheet lead",
]);

const REAL_REMARK_SIGNAL_REGEX =
  /\b(nr|n\/r|busy|off|switch\s*off|switched\s*off|ring|ringing|call|called|calling|callback|call\s*back|wa|whatsapp|whats\s*app|msg|message|sent|send|drop|dropped|interest|interested|not\s*interest|visit|office|meet|meeting|doc|docs|document|cv|resume|passport|budget|wrong|invalid|disconnect|disconnected|follow|followup|follow\s*up|tomorrow|today|later|evening|morning|afternoon|next\s*week|next\s*month|paid|retainer|fee|fees|apply|applied|visa|study|work|pr|spoke|talk|talked|explain|explained|share|shared|plan|cancel|reject|rejected|decline|declined|no\s*answer|no\s*response|not\s*answering|not\s*reachable|unreachable|out\s*of\s*service|voice\s*mail|voicemail|line\s*busy|cut\s*the\s*call|hung\s*up|will\s*come|will\s*revert|revert|check|confirm|confirmed|hold|wait|waiting|already|enquir|inquir|location|address|pin|details|info|quote|eligib|process|slot|book|booked|appointment|schedul|interview|salary|job|course|university|college|intake|ielts|degree|diploma|experience)\b/i;

/**
 * Returns true if a remark text is just a location, state, nationality, language,
 * country code, phone/email, or other non-remark CSV metadata cell.
 */
export function isMetadataNoiseRemark(body?: string | null): boolean {
  const raw = (body || "").trim();
  if (!raw) return true;
  const normalized = raw
    .toLowerCase()
    .replace(/[_|]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
  if (!normalized) return true;

  // Allow explicit short real remarks like "NR", "WA", "Off"
  if (/^(nr|n\/r|wa|off|busy)$/i.test(raw)) return false;

  // Exact match against known countries, nationalities, states, cities, languages
  if (METADATA_NOISE_EXACT.has(normalized)) return true;

  // 2-letter codes (e.g. "IN", "AE", "KL", "WB", "PH", "PB")
  if (/^[a-z]{2}$/i.test(normalized)) return true;

  // Pure phone number or email
  if (/^(p:)?\+?\d[\d\s\-()]{6,}$/.test(raw)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return true;

  // Multi-part slash/comma lists of only known locations/languages (e.g. "Kerala / India", "Hindi, Punjabi")
  const parts = normalized.split(/[,/]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1 && parts.every((p) => METADATA_NOISE_EXACT.has(p))) {
    return true;
  }

  return false;
}

/**
 * Returns true if an activity was auto-inserted during a historical CSV/sheet upload
 * (saved at exact +1m, +2m, ... offsets from lead.createdAt) rather than logged live by an advisor.
 */
export function isImportedSheetRemark(
  act: {
    type: string;
    createdAt?: Date | string | null;
  },
  lead: {
    createdByAdvisorId: number | null;
    campaignName: string;
    createdAt?: Date | string | null;
  }
): boolean {
  const isManualCsv =
    lead.createdByAdvisorId !== null ||
    lead.campaignName === "CSV Lead Import" ||
    lead.campaignName === "Advisor Sheet Import";
  if (!isManualCsv) return false;
  if (act.type !== "NOTE") return false;
  if (!act.createdAt || !lead.createdAt) return false;
  const actMs = new Date(act.createdAt).getTime();
  const leadMs = new Date(lead.createdAt).getTime();
  if (Number.isNaN(actMs) || Number.isNaN(leadMs)) return false;
  const diffMs = actMs - leadMs;
  return diffMs >= 0 && diffMs <= 15 * 60_000 && diffMs % 60_000 === 0;
}

/**
 * Returns true ONLY for real human-written remarks/interactions (calls, WhatsApps,
 * meetings, emails, notes), excluding all system/routing/assignment/transfer/stage/doc logs
 * and CSV-imported demographic/location noise (e.g. "Kerala", "Bengal", "Filipino").
 */
export function isHumanRemarkActivity(
  act: {
    advisorId: number | null;
    type: string;
    direction?: string | null;
    body?: string | null;
    createdAt?: Date | string | null;
  },
  context?: {
    isManualCsvLead?: boolean;
    leadCreatedAt?: Date | string | null;
  }
): boolean {
  if (isSystemInternalActivity(act)) return false;
  if (
    act.type === "STAGE_CHANGE" ||
    act.type === "DOCUMENT" ||
    act.type === "SYSTEM"
  ) {
    return false;
  }
  const b = (act.body || "").trim();
  if (!b) return false;
  if (
    /^(Lead assigned to |Lead transferred from |Lead verified & approved by |Lead approved by |Lead submitted by |Lead created by |Lead reassigned |Lead captured|Auto-assigned |45s routing window|Meta Lead Form|Submitted Meta|Imported from |Moved stage from |Stage changed |Marked as contacted|Started tracking document |Removed tracked document |Renamed document |Updated document |Created \d+-split payment plan|Payment reverted to Pending:)/i.test(
      b
    )
  ) {
    return false;
  }
  if (isMetadataNoiseRemark(b)) return false;

  // For Manual CSV leads, auto-imported CSV cells saved at import time (within 10m of lead.createdAt)
  // that are 1-2 words with no real remark signal (e.g. an unlisted city/nationality/job tag) are not real remarks.
  if (context?.isManualCsvLead && act.createdAt && context.leadCreatedAt) {
    const actMs = new Date(act.createdAt).getTime();
    const leadMs = new Date(context.leadCreatedAt).getTime();
    if (
      !Number.isNaN(actMs) &&
      !Number.isNaN(leadMs) &&
      Math.abs(actMs - leadMs) <= 10 * 60_000
    ) {
      const wordCount = b.split(/\s+/).filter(Boolean).length;
      if (wordCount <= 2 && !REAL_REMARK_SIGNAL_REGEX.test(b)) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Strips internal ad/platform tracking tags from lead.notes for non-admin advisors
 * while preserving client qualification answers (Living in, Destination, Passport, etc.).
 */
export function sanitizeNotesForAdvisor(notes?: string | null): string {
  if (!notes?.trim()) return "";
  return notes
    .split(" | ")
    .map((p) => p.trim())
    .filter(
      (p) =>
        p &&
        !/^Ad\/Hook:/i.test(p) &&
        !/^Platform:/i.test(p)
    )
    .join(" | ");
}
