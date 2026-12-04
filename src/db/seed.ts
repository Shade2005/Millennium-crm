import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, pool } from "./index";
import {
  advisors,
  campaigns,
  leads,
  leadDocuments,
  activities,
  routingRules,
} from "./schema";
import { SERVICES, type ServiceKey } from "../lib/domain";

function minutesAgo(mins: number): Date {
  return new Date(Date.now() - mins * 60 * 1000);
}

function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * 3600 * 1000);
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 3600 * 1000);
}

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 24 * 3600 * 1000);
}

function dateStringDaysFromNow(days: number): string {
  return daysFromNow(days).toISOString().slice(0, 10);
}

async function seed() {
  console.log("Seeding Millennium Advisory CRM database...");

  const existingAdvisors = await db.select({ id: advisors.id }).from(advisors);
  if (existingAdvisors.length > 0) {
    console.log("Database already seeded. Skipping.");
    await pool.end();
    return;
  }

  const passwordHash = await bcrypt.hash("Millennium2026!", 10);

  const insertedAdvisors = await db
    .insert(advisors)
    .values([
      {
        name: "Kusum Sharma",
        email: "kusum@millenniumadvisoryservices.com",
        passwordHash,
        role: "admin",
        title: "Founder & CEO",
        languages: ["English", "Hindi"],
        services: ["STUDY", "WORK", "IMMIGRATION", "VISIT"],
        avatarColor: "#181817",
      },
      {
        name: "Hamza",
        email: "hamza@theflexflow.in",
        passwordHash,
        role: "admin",
        title: "Admin",
        languages: ["English", "Hindi"],
        services: ["STUDY", "WORK", "IMMIGRATION", "VISIT"],
        avatarColor: "#2C2B29",
      },
      {
        name: "Diya",
        email: "diya@millenniumadvisoryservices.com",
        passwordHash,
        role: "admin",
        title: "Admin",
        languages: ["English", "Hindi"],
        services: ["STUDY", "WORK", "IMMIGRATION", "VISIT"],
        avatarColor: "#3F3D38",
      },
      {
        name: "Aneesha Nair",
        email: "aneesha@millenniumadvisoryservices.com",
        passwordHash,
        role: "advisor",
        title: "Senior Mobility Advisor",
        languages: ["English", "Malayalam", "Tamil"],
        services: ["WORK", "STUDY", "VISIT"],
        avatarColor: "#57554F",
      },
      {
        name: "Kasun Perera",
        email: "kasun@millenniumadvisoryservices.com",
        passwordHash,
        role: "advisor",
        title: "Study Abroad Advisor",
        languages: ["English", "Sinhala", "Tamil"],
        services: ["STUDY", "VISIT"],
        avatarColor: "#7C7970",
      },
      {
        name: "Maria Santos",
        email: "maria@millenniumadvisoryservices.com",
        passwordHash,
        role: "advisor",
        title: "Work Abroad Advisor",
        languages: ["English", "Tagalog"],
        services: ["WORK", "IMMIGRATION"],
        avatarColor: "#9A3412",
      },
      {
        name: "Rohan Mehta",
        email: "rohan@millenniumadvisoryservices.com",
        passwordHash,
        role: "advisor",
        title: "Immigration & Visit Advisor",
        languages: ["English", "Hindi", "Nepali"],
        services: ["IMMIGRATION", "VISIT", "WORK"],
        avatarColor: "#3F3D38",
      },
    ])
    .returning();

  const byEmail = new Map(insertedAdvisors.map((a) => [a.email, a]));
  const aneesha = byEmail.get("aneesha@millenniumadvisoryservices.com")!;
  const kasun = byEmail.get("kasun@millenniumadvisoryservices.com")!;
  const maria = byEmail.get("maria@millenniumadvisoryservices.com")!;
  const rohan = byEmail.get("rohan@millenniumadvisoryservices.com")!;

  // Routing rules
  await db.insert(routingRules).values([
    { service: "STUDY", language: "Sinhala", advisorId: kasun.id, priority: 100, active: true },
    { service: "ANY", language: "Sinhala", advisorId: kasun.id, priority: 90, active: true },
    { service: "WORK", language: "Malayalam", advisorId: aneesha.id, priority: 100, active: true },
    { service: "ANY", language: "Malayalam", advisorId: aneesha.id, priority: 90, active: true },
    { service: "ANY", language: "Tamil", advisorId: aneesha.id, priority: 85, active: true },
    { service: "ANY", language: "Tagalog", advisorId: maria.id, priority: 95, active: true },
    { service: "IMMIGRATION", language: "Hindi", advisorId: rohan.id, priority: 95, active: true },
    { service: "ANY", language: "Nepali", advisorId: rohan.id, priority: 90, active: true },
    { service: "VISIT", language: "ANY", advisorId: rohan.id, priority: 50, active: true },
    { service: "STUDY", language: "ANY", advisorId: kasun.id, priority: 50, active: true },
    { service: "WORK", language: "ANY", advisorId: aneesha.id, priority: 50, active: true },
    { service: "IMMIGRATION", language: "ANY", advisorId: rohan.id, priority: 50, active: true },
  ]);

  // Real Millennium Advisory mobility campaigns (strictly excluding Startup Services / Company Formation)
  const insertedCampaigns = await db
    .insert(campaigns)
    .values([
      {
        name: "Student Visa WhatsApp Leads SL Oct 28",
        channel: "WHATSAPP_AD",
        service: "STUDY",
        corridor: "LKA -> DXB",
        language: "Sinhala",
        spendAed: 330.57,
        resultsCount: 51,
        impressions: 91068,
        reach: 66360,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "Student Visa WhatsApp Leads NL Oct 31",
        channel: "WHATSAPP_AD",
        service: "STUDY",
        corridor: "NPL -> DXB",
        language: "Nepali",
        spendAed: 94.85,
        resultsCount: 38,
        impressions: 38707,
        reach: 27737,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "Student Visa From UAE Nov 26",
        channel: "META_AD",
        service: "STUDY",
        corridor: "UAE -> UK",
        language: "English",
        spendAed: 76.53,
        resultsCount: 3,
        impressions: 1015,
        reach: 762,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "Albania Hiring Oct 28 Kerala",
        channel: "WHATSAPP_AD",
        service: "WORK",
        corridor: "IND -> ALB",
        language: "Malayalam",
        spendAed: 124.09,
        resultsCount: 107,
        impressions: 20240,
        reach: 10600,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "Albania Hiring Oct 28 North",
        channel: "WHATSAPP_AD",
        service: "WORK",
        corridor: "IND -> ALB",
        language: "Hindi",
        spendAed: 125.85,
        resultsCount: 120,
        impressions: 24528,
        reach: 14034,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "Albania Hiring Oct 28 UAE",
        channel: "WHATSAPP_AD",
        service: "WORK",
        corridor: "UAE -> ALB",
        language: "English",
        spendAed: 161.8,
        resultsCount: 31,
        impressions: 11127,
        reach: 6904,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "Portugal Hiring Oct 30 UAE",
        channel: "WHATSAPP_AD",
        service: "WORK",
        corridor: "UAE -> PRT",
        language: "English",
        spendAed: 117.0,
        resultsCount: 43,
        impressions: 13710,
        reach: 8815,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "Portugal Hiring Oct 30 Kerala",
        channel: "WHATSAPP_AD",
        service: "WORK",
        corridor: "IND -> PRT",
        language: "Malayalam",
        spendAed: 191.88,
        resultsCount: 261,
        impressions: 50610,
        reach: 28968,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "Portugal Hiring Oct 30 North",
        channel: "WHATSAPP_AD",
        service: "WORK",
        corridor: "IND -> PRT",
        language: "Hindi",
        spendAed: 115.11,
        resultsCount: 162,
        impressions: 35386,
        reach: 24577,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "All Hiring UAE Nov 26 Malayalam",
        channel: "META_AD",
        service: "WORK",
        corridor: "UAE -> EUR",
        language: "Malayalam",
        spendAed: 143.64,
        resultsCount: 23,
        impressions: 4502,
        reach: 2486,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "Visit Visa From UAE Nov 26",
        channel: "META_AD",
        service: "VISIT",
        corridor: "UAE -> SCH",
        language: "English",
        spendAed: 84.11,
        resultsCount: 3,
        impressions: 1081,
        reach: 773,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "All Visit Visa From UAE Nov 26",
        channel: "META_AD",
        service: "VISIT",
        corridor: "UAE -> UK",
        language: "English",
        spendAed: 66.42,
        resultsCount: 3,
        impressions: 631,
        reach: 469,
        periodLabel: "Oct 31 - Nov 29, 2026",
      },
      {
        name: "IG Reel - Comment STUDY",
        channel: "IG_REEL_DM",
        service: "STUDY",
        corridor: "UAE -> CAN",
        language: "English",
        spendAed: 0,
        resultsCount: 19,
        impressions: 14200,
        reach: 11800,
        periodLabel: "Nov 2026",
      },
      {
        name: "IG Reel - Comment WORK",
        channel: "IG_REEL_DM",
        service: "WORK",
        corridor: "IND -> PRT",
        language: "English",
        spendAed: 0,
        resultsCount: 27,
        impressions: 18400,
        reach: 15100,
        periodLabel: "Nov 2026",
      },
      {
        name: "IG Reel - Comment VISIT",
        channel: "IG_REEL_DM",
        service: "VISIT",
        corridor: "UAE -> SCH",
        language: "English",
        spendAed: 0,
        resultsCount: 24,
        impressions: 16900,
        reach: 13400,
        periodLabel: "Nov 2026",
      },
      {
        name: "IG Reel - Comment PR",
        channel: "IG_REEL_DM",
        service: "IMMIGRATION",
        corridor: "UAE -> CAN",
        language: "English",
        spendAed: 0,
        resultsCount: 14,
        impressions: 11300,
        reach: 9400,
        periodLabel: "Nov 2026",
      },
    ])
    .returning();

  const campaignByName = new Map(insertedCampaigns.map((c) => [c.name, c]));

  type SeedLead = {
    fullName: string;
    phone: string;
    email: string;
    service: ServiceKey;
    stage: string;
    source: "META_AD" | "WHATSAPP" | "IG_DM" | "WALK_IN" | "REFERRAL";
    campaignName: string;
    corridor: string;
    language: string;
    advisorId: number;
    dealValueAed: number;
    retainerPaidAed: number;
    notes: string;
    createdAt: Date;
    firstContactedAt: Date | null;
    nextFollowupAt: Date | null;
    docPreset: "all_verified" | "partial" | "missing" | "expiring_passport";
    thread: { type: "WHATSAPP" | "IG_DM" | "CALL" | "NOTE"; direction: "INBOUND" | "OUTBOUND" | "INTERNAL"; body: string; offsetMins: number }[];
  };

  const seedLeads: SeedLead[] = [
    // Untouched SLA leads (live queue!)
    {
      fullName: "Tharindu Wickramasinghe",
      phone: "+94774829104",
      email: "tharindu.w@gmail.com",
      service: "STUDY",
      stage: "New Lead",
      source: "WHATSAPP",
      campaignName: "Student Visa WhatsApp Leads SL Oct 28",
      corridor: "LKA -> DXB",
      language: "Sinhala",
      advisorId: kasun.id,
      dealValueAed: 4500,
      retainerPaidAed: 0,
      notes: "Completed A-Levels, looking for Jan 2027 Business Management intake in Dubai.",
      createdAt: minutesAgo(28),
      firstContactedAt: null,
      nextFollowupAt: minutesAgo(5),
      docPreset: "missing",
      thread: [
        {
          type: "WHATSAPP",
          direction: "INBOUND",
          body: "Hello, I saw your ad for Dubai student visa from Sri Lanka. Need details on tuition and part-time options.",
          offsetMins: 28,
        },
      ],
    },
    {
      fullName: "Praveen Krishnan",
      phone: "+971528471920",
      email: "praveen.krishnan@outlook.com",
      service: "WORK",
      stage: "New Lead",
      source: "META_AD",
      campaignName: "All Hiring UAE Nov 26 Malayalam",
      corridor: "UAE -> EUR",
      language: "Malayalam",
      advisorId: aneesha.id,
      dealValueAed: 7800,
      retainerPaidAed: 0,
      notes: "HVAC technician in Sharjah with 6 years GCC experience.",
      createdAt: minutesAgo(19),
      firstContactedAt: null,
      nextFollowupAt: minutesAgo(2),
      docPreset: "missing",
      thread: [
        {
          type: "WHATSAPP",
          direction: "INBOUND",
          body: "Hi, I submitted the form for Europe work visa. I have 6 years HVAC experience in UAE.",
          offsetMins: 19,
        },
      ],
    },
    {
      fullName: "Nadia Al Mansoori",
      phone: "+971509183422",
      email: "nadia.mansoori@gmail.com",
      service: "VISIT",
      stage: "New Lead",
      source: "IG_DM",
      campaignName: "IG Reel - Comment VISIT",
      corridor: "UAE -> SCH",
      language: "English",
      advisorId: rohan.id,
      dealValueAed: 2400,
      retainerPaidAed: 0,
      notes: "Commented VISIT on Schengen refusal-proof reel. Travelling with spouse in Feb.",
      createdAt: minutesAgo(8),
      firstContactedAt: null,
      nextFollowupAt: daysFromNow(0),
      docPreset: "missing",
      thread: [
        {
          type: "IG_DM",
          direction: "INBOUND",
          body: "Commented VISIT — requested Schengen rejection-proof checklist.",
          offsetMins: 8,
        },
      ],
    },

    // STUDY ABROAD
    {
      fullName: "Dilshan Fernando",
      phone: "+94718830219",
      email: "dilshan.f@yahoo.com",
      service: "STUDY",
      stage: "Retainer Paid",
      source: "WHATSAPP",
      campaignName: "Student Visa WhatsApp Leads SL Oct 28",
      corridor: "LKA -> DXB",
      language: "Sinhala",
      advisorId: kasun.id,
      dealValueAed: 4800,
      retainerPaidAed: 4800,
      notes: "Retainer settled via bank transfer. Waiting for attested O/L & A/L transcripts.",
      createdAt: daysAgo(6),
      firstContactedAt: daysAgo(6),
      nextFollowupAt: hoursAgo(3),
      docPreset: "partial",
      thread: [
        { type: "WHATSAPP", direction: "INBOUND", body: "Interested in Dubai BBA program.", offsetMins: 8600 },
        { type: "CALL", direction: "OUTBOUND", body: "15m counseling call completed with student and father.", offsetMins: 8588 },
        { type: "WHATSAPP", direction: "OUTBOUND", body: "Sent university shortlist and retainer invoice.", offsetMins: 4300 },
      ],
    },
    {
      fullName: "Suman Gurung",
      phone: "+9779841209844",
      email: "suman.gurung@gmail.com",
      service: "STUDY",
      stage: "Docs Collection",
      source: "WHATSAPP",
      campaignName: "Student Visa WhatsApp Leads NL Oct 31",
      corridor: "NPL -> DXB",
      language: "Nepali",
      advisorId: rohan.id,
      dealValueAed: 4500,
      retainerPaidAed: 4500,
      notes: "Offer letter issued; passport expires in 45 days so renewal flagged.",
      createdAt: daysAgo(11),
      firstContactedAt: daysAgo(11),
      nextFollowupAt: daysFromNow(1),
      docPreset: "expiring_passport",
      thread: [
        { type: "WHATSAPP", direction: "INBOUND", body: "Hi, looking for hospitality diploma in Dubai.", offsetMins: 15800 },
        { type: "WHATSAPP", direction: "OUTBOUND", body: "Flagged passport validity requirement (needs 12+ months).", offsetMins: 1400 },
      ],
    },
    {
      fullName: "Aarav Sharma",
      phone: "+971554029183",
      email: "aarav.sharma@icloud.com",
      service: "STUDY",
      stage: "Uni Shortlist",
      source: "META_AD",
      campaignName: "Student Visa From UAE Nov 26",
      corridor: "UAE -> UK",
      language: "English",
      advisorId: kasun.id,
      dealValueAed: 6500,
      retainerPaidAed: 0,
      notes: "Comparing MSc Data Science options in Manchester and Leeds. IELTS 7.0.",
      createdAt: daysAgo(3),
      firstContactedAt: daysAgo(3),
      nextFollowupAt: daysFromNow(0),
      docPreset: "partial",
      thread: [
        { type: "CALL", direction: "OUTBOUND", body: "Spoke for 12 mins; sending 3 UK Russell Group options.", offsetMins: 4310 },
      ],
    },
    {
      fullName: "Meera Nair",
      phone: "+971563310945",
      email: "meera.nair@gmail.com",
      service: "STUDY",
      stage: "Approved",
      source: "IG_DM",
      campaignName: "IG Reel - Comment STUDY",
      corridor: "UAE -> CAN",
      language: "Malayalam",
      advisorId: aneesha.id,
      dealValueAed: 7200,
      retainerPaidAed: 7200,
      notes: "Canadian study permit approved for Jan intake. Pre-departure briefing scheduled.",
      createdAt: daysAgo(24),
      firstContactedAt: daysAgo(24),
      nextFollowupAt: daysFromNow(5),
      docPreset: "all_verified",
      thread: [
        { type: "IG_DM", direction: "INBOUND", body: "Commented STUDY on scholarship window reel.", offsetMins: 34500 },
        { type: "WHATSAPP", direction: "OUTBOUND", body: "Visa stamp confirmed! Sending pre-departure checklist.", offsetMins: 720 },
      ],
    },
    {
      fullName: "Kavindi Jayawardena",
      phone: "+94769201441",
      email: "kavindi.j@gmail.com",
      service: "STUDY",
      stage: "Contacted",
      source: "WHATSAPP",
      campaignName: "Student Visa WhatsApp Leads SL Oct 28",
      corridor: "LKA -> DXB",
      language: "Sinhala",
      advisorId: kasun.id,
      dealValueAed: 4500,
      retainerPaidAed: 0,
      notes: "Requested parent call on Saturday afternoon.",
      createdAt: daysAgo(2),
      firstContactedAt: daysAgo(2),
      nextFollowupAt: daysFromNow(2),
      docPreset: "missing",
      thread: [
        { type: "WHATSAPP", direction: "OUTBOUND", body: "Shared Dubai tuition breakdown and intake calendar.", offsetMins: 2870 },
      ],
    },

    // WORK ABROAD
    {
      fullName: "Jithin Mathew",
      phone: "+919847123098",
      email: "jithin.mathew@gmail.com",
      service: "WORK",
      stage: "Retainer Paid",
      source: "WHATSAPP",
      campaignName: "Portugal Hiring Oct 30 Kerala",
      corridor: "IND -> PRT",
      language: "Malayalam",
      advisorId: aneesha.id,
      dealValueAed: 8500,
      retainerPaidAed: 8500,
      notes: "Warehouse logistics supervisor. PCC applied in Kochi.",
      createdAt: daysAgo(8),
      firstContactedAt: daysAgo(8),
      nextFollowupAt: hoursAgo(5),
      docPreset: "partial",
      thread: [
        { type: "WHATSAPP", direction: "INBOUND", body: "Interested in Portugal logistics opening.", offsetMins: 11520 },
        { type: "CALL", direction: "OUTBOUND", body: "Verified 5 years experience; retainer received.", offsetMins: 10200 },
      ],
    },
    {
      fullName: "Rakesh Kumar",
      phone: "+919811402933",
      email: "rakesh.kumar91@gmail.com",
      service: "WORK",
      stage: "Offer & Visa",
      source: "WHATSAPP",
      campaignName: "Albania Hiring Oct 28 North",
      corridor: "IND -> ALB",
      language: "Hindi",
      advisorId: rohan.id,
      dealValueAed: 6800,
      retainerPaidAed: 6800,
      notes: "Employer contract signed. Embassy biometric appointment next week.",
      createdAt: daysAgo(18),
      firstContactedAt: daysAgo(18),
      nextFollowupAt: daysFromNow(1),
      docPreset: "all_verified",
      thread: [
        { type: "WHATSAPP", direction: "OUTBOUND", body: "Contract received from Tirana employer. Medical report verified.", offsetMins: 1440 },
      ],
    },
    {
      fullName: "Maricel Dela Cruz",
      phone: "+971582104491",
      email: "maricel.dc@gmail.com",
      service: "WORK",
      stage: "Interview Prep",
      source: "WHATSAPP",
      campaignName: "Portugal Hiring Oct 30 UAE",
      corridor: "UAE -> PRT",
      language: "Tagalog",
      advisorId: maria.id,
      dealValueAed: 8200,
      retainerPaidAed: 8200,
      notes: "Hospitality supervisor in Dubai Marina. Mock interview done.",
      createdAt: daysAgo(12),
      firstContactedAt: daysAgo(12),
      nextFollowupAt: daysFromNow(0),
      docPreset: "partial",
      thread: [
        { type: "CALL", direction: "OUTBOUND", body: "Completed 30-min employer interview prep in Tagalog/English.", offsetMins: 2880 },
      ],
    },
    {
      fullName: "Sajith Thomas",
      phone: "+919447882105",
      email: "sajith.thomas@yahoo.com",
      service: "WORK",
      stage: "Eligibility & CV",
      source: "WHATSAPP",
      campaignName: "Albania Hiring Oct 28 Kerala",
      corridor: "IND -> ALB",
      language: "Malayalam",
      advisorId: aneesha.id,
      dealValueAed: 6500,
      retainerPaidAed: 0,
      notes: "Electrician with Gulf return experience. Reviewing CV formatting.",
      createdAt: daysAgo(4),
      firstContactedAt: daysAgo(4),
      nextFollowupAt: daysFromNow(1),
      docPreset: "missing",
      thread: [
        { type: "WHATSAPP", direction: "OUTBOUND", body: "Sent international CV format guide.", offsetMins: 5700 },
      ],
    },
    {
      fullName: "Farhan Siddiqui",
      phone: "+971507741298",
      email: "farhan.s@gmail.com",
      service: "WORK",
      stage: "Relocated",
      source: "IG_DM",
      campaignName: "IG Reel - Comment WORK",
      corridor: "UAE -> PRT",
      language: "English",
      advisorId: maria.id,
      dealValueAed: 8500,
      retainerPaidAed: 8500,
      notes: "Landed in Porto. Post-arrival NIF & accommodation check completed.",
      createdAt: daysAgo(27),
      firstContactedAt: daysAgo(27),
      nextFollowupAt: daysFromNow(14),
      docPreset: "all_verified",
      thread: [
        { type: "WHATSAPP", direction: "INBOUND", body: "Reached Porto safely! Thanks to the whole Millennium team.", offsetMins: 2100 },
      ],
    },
    {
      fullName: "Deepak Verma",
      phone: "+919910448217",
      email: "deepak.verma@gmail.com",
      service: "WORK",
      stage: "Contacted",
      source: "WHATSAPP",
      campaignName: "Portugal Hiring Oct 30 North",
      corridor: "IND -> PRT",
      language: "Hindi",
      advisorId: rohan.id,
      dealValueAed: 7500,
      retainerPaidAed: 0,
      notes: "Requested family accommodation details in Portugal.",
      createdAt: daysAgo(1),
      firstContactedAt: daysAgo(1),
      nextFollowupAt: daysFromNow(0),
      docPreset: "missing",
      thread: [
        { type: "CALL", direction: "OUTBOUND", body: "Initial screening call completed in 9 minutes.", offsetMins: 1430 },
      ],
    },

    // IMMIGRATION & RESIDENCY
    {
      fullName: "Vikramaditya Rao",
      phone: "+971506129940",
      email: "vikram.rao@proton.me",
      service: "IMMIGRATION",
      stage: "Retainer Paid",
      source: "IG_DM",
      campaignName: "IG Reel - Comment PR",
      corridor: "UAE -> CAN",
      language: "English",
      advisorId: rohan.id,
      dealValueAed: 16500,
      retainerPaidAed: 16500,
      notes: "Express Entry + spouse open work permit. WES ECA in progress.",
      createdAt: daysAgo(14),
      firstContactedAt: daysAgo(14),
      nextFollowupAt: daysFromNow(1),
      docPreset: "partial",
      thread: [
        { type: "IG_DM", direction: "INBOUND", body: "Commented PR — CRS score 478, looking for Canada PR.", offsetMins: 20160 },
        { type: "CALL", direction: "OUTBOUND", body: "Full points breakdown reviewed with Kusum and Rohan.", offsetMins: 18500 },
      ],
    },
    {
      fullName: "Neha & Arjun Kapoor",
      phone: "+971524908812",
      email: "arjun.kapoor@gmail.com",
      service: "IMMIGRATION",
      stage: "Doc Verification",
      source: "WALK_IN",
      campaignName: "Sheikh Zayed Rd Walk-in",
      corridor: "UAE -> PRT",
      language: "Hindi",
      advisorId: rohan.id,
      dealValueAed: 18000,
      retainerPaidAed: 18000,
      notes: "Portugal D7 passive income residency for family of 3. Marriage certificate needs apostille.",
      createdAt: daysAgo(19),
      firstContactedAt: daysAgo(19),
      nextFollowupAt: hoursAgo(2),
      docPreset: "expiring_passport",
      thread: [
        { type: "NOTE", direction: "INTERNAL", body: "Office consultation at Business Bay. Paid full retainer by card.", offsetMins: 27360 },
      ],
    },
    {
      fullName: "Jerome Bautista",
      phone: "+971559920144",
      email: "jerome.b@gmail.com",
      service: "IMMIGRATION",
      stage: "Assessment Done",
      source: "REFERRAL",
      campaignName: "Client Referral",
      corridor: "UAE -> CAN",
      language: "Tagalog",
      advisorId: maria.id,
      dealValueAed: 14500,
      retainerPaidAed: 0,
      notes: "Referred by Farhan. Evaluating Provincial Nominee Program options.",
      createdAt: daysAgo(5),
      firstContactedAt: daysAgo(5),
      nextFollowupAt: daysFromNow(2),
      docPreset: "missing",
      thread: [
        { type: "WHATSAPP", direction: "OUTBOUND", body: "Shared PR assessment report and retainer fee structure.", offsetMins: 4320 },
      ],
    },
    {
      fullName: "Tariq Al Hashimi",
      phone: "+971503391022",
      email: "tariq.hashimi@gmail.com",
      service: "IMMIGRATION",
      stage: "Filed",
      source: "WALK_IN",
      campaignName: "Sheikh Zayed Rd Walk-in",
      corridor: "UAE -> PRT",
      language: "English",
      advisorId: rohan.id,
      dealValueAed: 15500,
      retainerPaidAed: 15500,
      notes: "Application filed with VFS Dubai. Biometrics receipt uploaded.",
      createdAt: daysAgo(25),
      firstContactedAt: daysAgo(25),
      nextFollowupAt: daysFromNow(7),
      docPreset: "all_verified",
      thread: [
        { type: "WHATSAPP", direction: "OUTBOUND", body: "VFS submission completed. Tracking number sent.", offsetMins: 2880 },
      ],
    },

    // VISIT VISAS
    {
      fullName: "Zainab Hussain",
      phone: "+971547120089",
      email: "zainab.hussain@gmail.com",
      service: "VISIT",
      stage: "Retainer Paid",
      source: "META_AD",
      campaignName: "Visit Visa From UAE Nov 26",
      corridor: "UAE -> SCH",
      language: "English",
      advisorId: rohan.id,
      dealValueAed: 2400,
      retainerPaidAed: 2400,
      notes: "Previous Schengen refusal in 2024. Preparing strong cover letter and NOC.",
      createdAt: daysAgo(5),
      firstContactedAt: daysAgo(5),
      nextFollowupAt: daysFromNow(0),
      docPreset: "partial",
      thread: [
        { type: "CALL", direction: "OUTBOUND", body: "Reviewed 2024 refusal letter; identified weak itinerary.", offsetMins: 7100 },
      ],
    },
    {
      fullName: "Lakshmi Menon",
      phone: "+971568831209",
      email: "lakshmi.menon@gmail.com",
      service: "VISIT",
      stage: "Submitted",
      source: "META_AD",
      campaignName: "All Visit Visa From UAE Nov 26",
      corridor: "UAE -> UK",
      language: "Malayalam",
      advisorId: aneesha.id,
      dealValueAed: 2200,
      retainerPaidAed: 2200,
      notes: "UK 6-month tourist visa submitted for parents visiting London.",
      createdAt: daysAgo(10),
      firstContactedAt: daysAgo(10),
      nextFollowupAt: daysFromNow(4),
      docPreset: "all_verified",
      thread: [
        { type: "WHATSAPP", direction: "OUTBOUND", body: "Biometrics done at Wafi Mall. Decision expected in 10 working days.", offsetMins: 1440 },
      ],
    },
    {
      fullName: "Suresh Babu",
      phone: "+971508192231",
      email: "suresh.babu@gmail.com",
      service: "VISIT",
      stage: "Risk Check",
      source: "IG_DM",
      campaignName: "IG Reel - Comment VISIT",
      corridor: "UAE -> SCH",
      language: "Tamil",
      advisorId: aneesha.id,
      dealValueAed: 2200,
      retainerPaidAed: 0,
      notes: "Advised to wait 45 days to build consistent salary credit history before applying.",
      createdAt: daysAgo(3),
      firstContactedAt: daysAgo(3),
      nextFollowupAt: daysFromNow(10),
      docPreset: "missing",
      thread: [
        { type: "CALL", direction: "OUTBOUND", body: "Honest risk check: advised waiting until next 2 salary slips post.", offsetMins: 4300 },
      ],
    },
    {
      fullName: "Hamed Al Suwaidi",
      phone: "+971521104890",
      email: "hamed.suwaidi@gmail.com",
      service: "VISIT",
      stage: "Decision",
      source: "WHATSAPP",
      campaignName: "Visit Visa From UAE Nov 26",
      corridor: "UAE -> SCH",
      language: "English",
      advisorId: rohan.id,
      dealValueAed: 2600,
      retainerPaidAed: 2600,
      notes: "1-year multiple-entry Schengen visa approved.",
      createdAt: daysAgo(16),
      firstContactedAt: daysAgo(16),
      nextFollowupAt: null,
      docPreset: "all_verified",
      thread: [
        { type: "WHATSAPP", direction: "INBOUND", body: "Passport collected with 1-year multi-entry stamp. Thank you!", offsetMins: 720 },
      ],
    },
  ];

  for (const item of seedLeads) {
    const camp = campaignByName.get(item.campaignName);
    const [createdLead] = await db
      .insert(leads)
      .values({
        fullName: item.fullName,
        phone: item.phone,
        whatsapp: item.phone,
        email: item.email,
        service: item.service,
        stage: item.stage,
        source: item.source,
        campaignId: camp?.id ?? null,
        campaignName: item.campaignName,
        corridor: item.corridor,
        language: item.language,
        assignedAdvisorId: item.advisorId,
        dealValueAed: item.dealValueAed,
        retainerPaidAed: item.retainerPaidAed,
        notes: item.notes,
        firstContactedAt: item.firstContactedAt,
        nextFollowupAt: item.nextFollowupAt,
        createdAt: item.createdAt,
        updatedAt: item.createdAt,
      })
      .returning();

    // Create default checklist for the lead's service
    const checklist = SERVICES[item.service].defaultChecklist;
    const docRows = checklist.map((doc, idx) => {
      let status: "MISSING" | "SUBMITTED" | "VERIFIED" = "MISSING";
      let expiryDate: string | null = null;

      if (item.docPreset === "all_verified") {
        status = "VERIFIED";
        if (idx === 0) expiryDate = dateStringDaysFromNow(620);
      } else if (item.docPreset === "partial") {
        status = idx < 3 ? "VERIFIED" : idx === 3 ? "SUBMITTED" : "MISSING";
        if (idx === 0) expiryDate = dateStringDaysFromNow(480);
      } else if (item.docPreset === "expiring_passport") {
        status = idx === 0 ? "SUBMITTED" : idx < 3 ? "VERIFIED" : "MISSING";
        if (idx === 0) expiryDate = dateStringDaysFromNow(45);
      }

      return {
        leadId: createdLead.id,
        label: doc.label,
        required: doc.required,
        status,
        expiryDate,
        notes: "",
      };
    });

    await db.insert(leadDocuments).values(docRows);

    if (item.thread.length > 0) {
      await db.insert(activities).values(
        item.thread.map((t) => ({
          leadId: createdLead.id,
          advisorId: t.direction === "INBOUND" ? null : item.advisorId,
          type: t.type,
          direction: t.direction,
          body: t.body,
          createdAt: minutesAgo(t.offsetMins),
        }))
      );
    }
  }

  // Verify count
  const totalLeads = await db.select({ id: leads.id }).from(leads);
  console.log(`Seeded ${insertedAdvisors.length} advisors, ${insertedCampaigns.length} campaigns, ${totalLeads.length} leads.`);
  await pool.end();
}

seed().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
