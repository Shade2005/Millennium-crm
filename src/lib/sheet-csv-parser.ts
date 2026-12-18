import Papa from "papaparse";
import {
  classifyCampaignService,
  inferDefaultsFromPhone,
  normalizeMetaLanguage,
  type ServiceKey,
} from "@/lib/domain";

export interface ParsedSheetLead {
  fullName: string;
  phone: string;
  whatsapp: string;
  email: string;
  language: string;
  service: ServiceKey;
  corridor: string;
  stage: string;
  notes: string;
  remarks: string[];
  createdAt?: Date;
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function cleanPhoneToken(raw: string): string {
  const s = raw
    .trim()
    .replace(/^p:/i, "")
    .replace(/^:+/, "")
    .replace(/\\/g, "")
    .replace(/\s+/g, "");
  return s;
}

function isPhoneCell(raw: string): boolean {
  const s = cleanPhoneToken(raw);
  if (!s || s === "#ERROR!") return false;
  const digits = s.replace(/[^\d]/g, "");
  return /^\+?\d{8,15}$/.test(s.replace(/[\-()]/g, "")) && digits.length >= 8 && digits.length <= 15;
}

function isEmailCell(raw: string): boolean {
  const s = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function parseSectionDate(cells: string[], referenceYear = new Date().getFullYear()): Date | null {
  const firstTwo = `${cells[0] || ""} ${cells[1] || ""}`.trim();
  // Match "Dec 05th", "Dec 16", "Nov 17", "5 Dec"
  const m1 = firstTwo.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (m1) {
    const month = MONTH_MAP[m1[1].toLowerCase().slice(0, 3)];
    const day = Number(m1[2]);
    if (month !== undefined && day >= 1 && day <= 31) {
      return new Date(Date.UTC(referenceYear, month, day, 8, 0, 0));
    }
  }
  const m2 = firstTwo.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/i);
  if (m2) {
    const day = Number(m2[1]);
    const month = MONTH_MAP[m2[2].toLowerCase().slice(0, 3)];
    if (month !== undefined && day >= 1 && day <= 31) {
      return new Date(Date.UTC(referenceYear, month, day, 8, 0, 0));
    }
  }
  return null;
}

function detectSectionService(cells: string[]): ServiceKey | null {
  const joined = cells.slice(0, 3).join(" ").toLowerCase();
  if (!joined.trim()) return null;
  if (/\bstudent\b/.test(joined) || /\bstudy\b/.test(joined)) return "STUDY";
  if (/\bwork\s*permit\b/.test(joined) || /\bwork\s*visa\b/.test(joined)) return "WORK";
  if (/\bvisit\s*visa\b/.test(joined)) return "VISIT";
  if (/\bimmigration\b|\bpr\b/.test(joined)) return "IMMIGRATION";
  return null;
}

function isSummaryOrHeaderRow(cells: string[]): boolean {
  const joined = cells.join(" ").toLowerCase();
  if (
    joined.includes("total leads") ||
    joined.includes("not connected") ||
    joined.includes("interested but not confirmed") ||
    joined.includes("second follow up")
  ) {
    return true;
  }
  return false;
}

function extractLanguage(cells: string[]): string {
  const priorityOrder = [
    ["malayalam", "Malayalam"],
    ["tamil", "Tamil"],
    ["gujarati", "Gujarati"],
    ["gujrati", "Gujarati"],
    ["punjabi", "Punjabi"],
    ["panjabi", "Punjabi"],
    ["nepali", "Nepali"],
    ["sinhala", "Sinhala"],
    ["filipino", "Filipino"],
    ["tagalog", "Filipino"],
    ["arabic", "Arabic"],
    ["hindi", "Hindi"],
    ["urdu", "Hindi"],
    ["urdo", "Hindi"],
    ["english", "English"],
    ["eng", "English"],
    ["anglisht", "English"],
  ] as const;

  for (const c of cells) {
    const low = c.trim().toLowerCase();
    if (!low || low.length > 50) continue;
    for (const [needle, normalized] of priorityOrder) {
      if (needle === "eng") {
        if (low === "eng") return normalized;
      } else if (low.includes(needle)) {
        return normalized;
      }
    }
  }
  return "";
}

function inferServiceFromRow(
  prePhoneCells: string[],
  remarks: string[],
  sectionService: ServiceKey | null
): ServiceKey {
  const preText = prePhoneCells.join(" ").toLowerCase();
  const remText = remarks.join(" ").toLowerCase();

  if (
    /business_&_management|healthcare_management|information_technology|construction_management|accounting,_finance_&_banking|digital_technology|\bacca\b|bachelor's_degree|master's_degree|higher_secondary/.test(
      preText
    )
  ) {
    return "STUDY";
  }
  if (
    /warehouse|wherehouse|storekeeper|store_keeper|picker_&_packer|inventory|\bdriver\b|general labor|house maid|steel fixer|welder|albania|portugal|poland/.test(
      preText
    )
  ) {
    return "WORK";
  }
  if (/australia pr|canada pr/.test(remText)) return "IMMIGRATION";
  if (/visit visa/.test(remText)) return "VISIT";
  if (/work visa|poland|portugal|albania/.test(remText)) return "WORK";
  if (/study visa|intake|university/.test(remText)) return "STUDY";

  if (sectionService) return sectionService;
  return classifyCampaignService(`${preText} ${remText}`);
}

export function inferStageFromRemarks(remarks: string[]): string {
  const cleaned = remarks.map((r) => r.trim()).filter(Boolean);
  if (cleaned.length === 0) return "New Lead";

  const lostRegex =
    /\b(not\s*interest\w*|not\s*interet\w*|plan\s*dropped|dropped(?!\s+(?:a\s+)?(?:wa\b|whats\s*app|whatsapp|msg|message|text|email|mail|him|her|them|details|info|location))|no\s*budget|wrong\s*number|rong\s*number|wromg\s*umber|invalid\s*num\w*|\binvalid\b|already\s*student|not\s*required|no\s*plans|asked\s*not\s*to\s*call|applied\s*already|60\s*years|in\s*kuwait\s*already|havent\s*enquired|paying\s*after\s*visa)\b/i;

  const qualifiedRegex =
    /\b(documents?\s*received|cv\s*received|cv\s*shared|will\s*share\s*doc|interested|visit\s*(our\s*)?office|office\s*location|will\s*visit|planning\s*to\s*visit|will\s*come|meet\s*out|explained\s*poland|looking\s*for\s*australia\s*pr|looking\s*for\s*dubai\s*study|looking\s*for\s*medicine|process\s*explained)\b/i;

  // Check from latest remark backwards so final outcome wins (e.g. "interested" -> "plan dropped" = Lost)
  for (let i = cleaned.length - 1; i >= 0; i--) {
    const r = cleaned[i];
    if (lostRegex.test(r)) return "Lost";
  }

  for (let i = cleaned.length - 1; i >= 0; i--) {
    const r = cleaned[i];
    if (qualifiedRegex.test(r)) return "Qualified / Assessment";
  }

  return "Contacted";
}

function isLikelyRemark(cell: string): boolean {
  const t = cell.trim();
  if (!t || t === "#ERROR!") return false;
  if (t.length <= 2 && t.toUpperCase() !== "NR") return false;
  // Common remark signals or multi-word sentences
  if (t.split(/\s+/).length >= 2) return true;
  if (/^(nr|off|busy|dropped|disconnected|invalid|interested|wa)$/i.test(t)) return true;
  return false;
}

function isLikelyLocation(cell: string): boolean {
  const t = cell.trim();
  if (!t || t === "#ERROR!") return false;
  if (/^[A-Z]{2}$/.test(t)) return true;
  const low = t.toLowerCase();
  if (
    /^(dubai|sharjah|ajman|abu dhabi|alain|al ain|ras al khaima|fujairah|umm al quwain|uae|united arab emirates|emirates|deira|india|rajasthan|kolkata|jammu|aligarh|jodhpur|wardha|ghaziabad|kakinada|varanasi|meerut|amritsar|chennai|hyderabad|bangalore|coimbatore|delhi|new delhi|ahmedabad|punjab|haryana|bihar|gujarat|gujrat|malappuram|palakkad|trivandrum|vellore|kathmandu|lalitpur|janakpur|butwal|biratnagar|surkhet|bharatpur|pakistan|sargodha|kabul|chittagong|cameroun|auraiya|jabalpur|pondicherry|kupwara|visakhapatnam|navi mumbai|warangal|mandsaur|udupi|puri|nizamabad|himachal pradesh|tamilnadu|faridabad|latur|nagaon|lahan|tokha|ramban|sullia|amroha|sal|pb|az|du)$/i.test(
      low
    )
  ) {
    return true;
  }
  return false;
}

export function parseAdvisorSheetCsv(csvText: string): ParsedSheetLead[] {
  const raw = Papa.parse<string[]>(csvText, {
    header: false,
    skipEmptyLines: true,
  });

  const results: ParsedSheetLead[] = [];
  let currentSectionDate: Date | undefined = undefined;
  let currentSectionService: ServiceKey | null = null;

  for (const rawRow of raw.data) {
    const cells = rawRow.map((c) => (c ?? "").trim());
    if (cells.every((c) => !c)) continue;

    // Check if this row is a section date / header row (no phone & no email)
    const hasPhone = cells.some(isPhoneCell);
    const hasEmail = cells.some(isEmailCell);

    if (!hasPhone && !hasEmail) {
      const parsedDate = parseSectionDate(cells);
      if (parsedDate) currentSectionDate = parsedDate;
      const secSrv = detectSectionService(cells);
      if (secSrv) currentSectionService = secSrv;
      continue;
    }

    if (isSummaryOrHeaderRow(cells)) continue;

    const emailIdx = cells.findIndex(isEmailCell);
    const phoneIndices: number[] = [];
    cells.forEach((c, idx) => {
      if (isPhoneCell(c)) phoneIndices.push(idx);
    });

    if (phoneIndices.length === 0) continue;

    // Prefer phone immediately before email, or first cell with p:/+ prefix
    let primaryPhoneIdx = phoneIndices.find(
      (idx) => emailIdx > 0 && idx === emailIdx - 1
    );
    if (primaryPhoneIdx === undefined) {
      primaryPhoneIdx =
        phoneIndices.find((idx) => /^p:/i.test(cells[idx]) || cells[idx].startsWith("+")) ??
        phoneIndices[0];
    }
    const secondaryPhoneIdx = phoneIndices.find(
      (idx) => idx !== primaryPhoneIdx && (emailIdx < 0 || idx > emailIdx)
    );

    const phone = cleanPhoneToken(cells[primaryPhoneIdx]);
    const whatsapp =
      secondaryPhoneIdx !== undefined
        ? cleanPhoneToken(cells[secondaryPhoneIdx])
        : phone;
    const email = emailIdx >= 0 ? cells[emailIdx] : "";

    // Find name: typically right before primaryPhoneIdx (or right before emailIdx if phone was empty before email)
    let nameIdx = -1;
    if (primaryPhoneIdx > 0 && cells[primaryPhoneIdx - 1] && !isPhoneCell(cells[primaryPhoneIdx - 1])) {
      nameIdx = primaryPhoneIdx - 1;
    } else if (emailIdx >= 2 && !cells[emailIdx - 1] && cells[emailIdx - 2]) {
      nameIdx = emailIdx - 2;
    } else if (cells[0] && !isPhoneCell(cells[0]) && !isEmailCell(cells[0])) {
      nameIdx = 0;
    }

    // Handle rows like "mohsin,english,pakistan,p:+971586538865,..." where name is at idx 0 and idx 2 is nationality
    if (
      nameIdx >= 2 &&
      /^(pakistan|pakistani|pakstian|india|indian|bangladesh|uae)$/i.test(cells[nameIdx]) &&
      cells[0]
    ) {
      nameIdx = 0;
    }

    let fullName = nameIdx >= 0 ? cells[nameIdx] : "";
    if (!fullName || /^[?\W_]+$/.test(fullName) || fullName === ".") {
      fullName = email ? email.split("@")[0] : "Sheet Lead";
    }

    // Everything after the last contact anchor (email / secondaryPhone) is location + remarks
    const anchorIdx = Math.max(
      primaryPhoneIdx,
      emailIdx,
      secondaryPhoneIdx ?? -1
    );
    const postCells = cells.slice(anchorIdx + 1).filter((c) => c && c !== "#ERROR!");

    let location = "";
    const remarks: string[] = [];
    for (let i = 0; i < postCells.length; i++) {
      const c = postCells[i];
      if (i === 0 && isLikelyLocation(c) && !isLikelyRemark(c)) {
        location = c;
      } else if (i === 0 && isLikelyLocation(c) && postCells.length > 1) {
        location = c;
      } else if (c.toLowerCase() === email.toLowerCase()) {
        // skip repeated email in city col
      } else {
        remarks.push(c);
      }
    }

    const prePhoneCells = cells.slice(0, Math.min(primaryPhoneIdx, emailIdx >= 0 ? emailIdx : primaryPhoneIdx));
    const service = inferServiceFromRow(prePhoneCells, remarks, currentSectionService);
    const phoneDefaults = inferDefaultsFromPhone(phone, service);

    const detectedLang =
      extractLanguage(prePhoneCells) ||
      normalizeMetaLanguage(phoneDefaults?.language) ||
      "English";

    const profileExtras = prePhoneCells
      .filter((_, idx) => idx !== nameIdx)
      .filter((c) => c && c !== "#ERROR!" && !isPhoneCell(c))
      .map((c) => c.replace(/_/g, " "));

    const notesParts: string[] = [];
    if (profileExtras.length > 0) {
      notesParts.push(profileExtras.slice(0, 4).join(" | "));
    }
    if (location) {
      notesParts.push(`Location: ${location}`);
    }

    const stage = inferStageFromRemarks(remarks);

    results.push({
      fullName,
      phone,
      whatsapp,
      email,
      language: detectedLang,
      service,
      corridor: phoneDefaults?.corridor || "UAE -> GBL",
      stage,
      notes: notesParts.join(" | "),
      remarks,
      createdAt: currentSectionDate,
    });
  }

  return results;
}
