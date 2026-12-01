// Typed shapes mirroring prisma/schema.prisma 1:1 (camelCase fields).
// The demo data adapter (lib/store.ts) serves these; production swaps in Prisma.

export type Role = "CUSTOMER" | "PRO" | "TALENT" | "ADMIN";
export type JobStatus = "OPEN" | "ACCEPTED" | "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "DISPUTED" | "CANCELLED" | "HIRED" | "CLOSED";
export type BidStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
export type MilestoneStatus = "UNFUNDED" | "HELD" | "RELEASED" | "REFUNDED";
export type VerificationTier = "NONE" | "BASIC_ID" | "VERIFIED_PRO";
export type AppointmentStatus = "PROPOSED" | "CONFIRMED" | "RESCHEDULED" | "DONE" | "NO_SHOW";
export type ChangeOrderStatus = "PROPOSED" | "APPROVED" | "REJECTED";
export type EvidenceKind = "BEFORE_PHOTO" | "AFTER_PHOTO" | "CHECKIN";
export type PaymentStatus = "REQUIRES_PAYMENT" | "HELD" | "RELEASED" | "REFUNDED" | "FAILED";
export type DisputeStatus = "OPEN" | "RESOLVED_RELEASE" | "RESOLVED_REFUND";
export type ReportStatus = "OPEN" | "REVIEWED" | "DISMISSED";
export type ClaimStatus = "UNCLAIMED" | "PENDING" | "CLAIMED";
export type DirectoryClaimStatus = "PENDING" | "APPROVED" | "REJECTED";
// Phase B: what kind of post this is. GIG = one-off home task (pro bids,
// as before); CONTRACT = multi-week / retainer-style (pros bid, talent
// may apply); JOB = employment-style posting (talent applies). Poster stays
// the CUSTOMER role; a JOB-type post is an employer post.
export type JobType = "GIG" | "CONTRACT" | "JOB";
export type ApplicationStatus = "PENDING" | "SHORTLISTED" | "ACCEPTED" | "DECLINED";
// Phase C: risk level on GIG posts. SIMPLE = open to anyone (talent may
// take it); LICENSED = verified pros only (talent takes are rejected
// server-side). Non-GIG posts carry the field too but never use it.
export type RiskLevel = "SIMPLE" | "LICENSED";

// Phase D — talent availability, set by the talent themselves. The
// employer search defaults to AVAILABLE only.
export type AvailabilityStatus = "AVAILABLE" | "ENGAGED" | "NOT_LOOKING";
export const AVAILABILITY_LABELS: Record<AvailabilityStatus, string> = {
  AVAILABLE: "Available",
  ENGAGED: "Engaged",
  NOT_LOOKING: "Not looking",
};

// Phase D — how a CONTRACT post bills its rate.
export type RateType = "FIXED" | "MONTHLY";
export const RATE_TYPE_LABELS: Record<RateType, string> = {
  FIXED: "Fixed project price",
  MONTHLY: "Monthly retainer",
};

// Phase D — contract terms, stored on a CONTRACT JobPost. All fields are
// optional: a poster may leave duration / rate / start open and agree them
// with the worker before acceptance.
export interface ContractTerms {
  durationWeeks: number | null;
  rateType: RateType | null;
  rateAmountCents: number | null;
  startDate: string | null; // YYYY-MM-DD
  renewal: boolean;
}

export type ContractStatus = "ACTIVE" | "COMPLETED" | "TERMINATED";
export type InvitationStatus = "PENDING" | "ACCEPTED" | "DECLINED";

// Phase D — a contract created on CONTRACT acceptance. Terms are a snapshot
// of the post's terms at acceptance; amountCents is the escrowed
// first-period value (the accepted bid total), so the money path is the
// same 30/70 milestone flow as every other post.
export interface Contract {
  id: string;
  jobId: string;
  employerId: string;
  workerId: string;
  durationWeeks: number | null;
  rateType: RateType | null;
  rateAmountCents: number | null;
  amountCents: number;
  startDate: string | null; // YYYY-MM-DD
  renewal: boolean;
  status: ContractStatus;
  createdAt: string;
  endedAt: string | null;
}

// Phase D — an employer invites a talent to apply to an open JOB/CONTRACT
// post. Accepting creates a normal Application; declining closes it.
export interface TalentInvitation {
  id: string;
  jobId: string;
  talentId: string;
  employerId: string;
  status: InvitationStatus;
  createdAt: string;
}

export interface User {
  id: string; email: string; passwordHash: string; // demo-only plaintext marker, see README
  role: Role; name: string; phoneNumber: string | null; phoneVerified: boolean; createdAt: string;
}
export interface CompanyProfile {
  id: string; userId: string; businessName: string; slug: string; website: string | null; skillsArray: string[];
  bio: string | null; portfolioUrls: string[]; isVerified: boolean; verificationTier: VerificationTier;
  backgroundCheckStatus: string | null; licenceNumber: string | null; licenceTrade: string | null; licenceState: string | null;
  serviceRadiusMiles: number; locationLat: number; locationLng: number; locationLabel: string;
  responseTimeHours: number; yearsInBusiness: number; createdAt: string;
}
// Phase F — a JOB post is a hire, not an escrowed engagement. A hired
// JOB post carries status HIRED + who/when on the post itself (no new
// table — Application + JobPost status, per the Phase F brief); the salary
// range is the post's budgetMin/Max (annual, for JOB posts).
export interface Hire {
  jobId: string; talentId: string; hiredAt: string; // ISO timestamp
  salaryMinCents: number; salaryMaxCents: number; // annual salary range, from the post
}

// Phase F — Tech job form fields. Employment type + work mode live on JOB
// posts only; external listings reuse them too.
export type EmploymentType = "FULL_TIME" | "PART_TIME";
export type WorkMode = "REMOTE" | "ONSITE" | "HYBRID";
export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
};
export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  REMOTE: "Remote",
  ONSITE: "On-site",
  HYBRID: "Hybrid",
};

export interface JobPost {
  id: string; customerId: string; title: string; category: string; description: string;
  budgetMinCents: number; budgetMaxCents: number;
  locationLat: number; locationLng: number; locationLabel: string; // rounded public coords
  status: JobStatus; type: JobType; riskLevel: RiskLevel; preferredDate: string | null; matchedProLimit: number;
  contractTerms: ContractTerms | null; // Phase D: meaningful only when type = CONTRACT.
  // Phase F — hire record (JOB posts only): who was hired, when. Null
  // until a JOB application is accepted; the salary range is budgetMin/Max.
  hiredTalentId: string | null; hiredAt: string | null; // ISO timestamp
  // Phase F — external Tech listings (curated vacancies on other companies'
  // sites): never escrowed, never applied to in-app — Apply redirects out.
  isExternal: boolean; externalApplyUrl: string | null; externalCompany: string | null; externalSource: string | null;
  // Phase F — JOB-post fields: salary is budgetMin/Max (annual); these
  // carry the rest of the posting. All null on non-JOB posts.
  employmentType: EmploymentType | null; workMode: WorkMode | null;
  minExperienceYears: number | null; skillsArray: string[];
  completionCode: string | null; // DEMO MODE only: plaintext so the customer can read it. Production path leaves this null.
  completionCodeHash: string | null; // sha256 of the code — always set when a code is issued (production source of truth)
  completionRequestedAt: string | null; createdAt: string;
}
export interface JobPrivateDetails {
  jobId: string; streetAddress: string; unit: string | null; zip: string; accessNotes: string | null;
}
export interface Appointment {
  id: string; jobId: string; proId: string; scheduledDate: string; windowStart: string; windowEnd: string;
  status: AppointmentStatus; createdAt: string;
}
export interface ProAvailability { id: string; proId: string; weekday: number; startTime: string; endTime: string; }
export interface Bid {
  id: string; jobId: string; proId: string; totalAmountCents: number;
  proCommissionRateBps: number; proCommissionCents: number; customerFeeRateBps: number; customerFeeCents: number;
  netPayoutCents: number; proposalText: string; status: BidStatus; expiresAt: string; createdAt: string;
}
export interface ChatMessage { id: string; jobId: string; senderId: string; messageText: string; flagged: boolean; timestamp: string; }
export interface Review {
  id: string; jobId: string; customerId: string; proId: string; ratingValue: number; reviewText: string; createdAt: string;
}
export interface PaymentMilestone {
  id: string; jobId: string; bidId: string; seq: number; label: string; amountCents: number;
  status: MilestoneStatus; paymentIntentId: string | null; transferId: string | null; createdAt: string;
}
export interface ChangeOrder {
  id: string; jobId: string; proId: string; description: string; deltaAmountCents: number;
  status: ChangeOrderStatus; approvedAt: string | null; createdAt: string;
}
export interface JobEvidence { id: string; jobId: string; uploadedBy: string; kind: EvidenceKind; storageKey: string; createdAt: string; }
export interface Payment {
  id: string; jobId: string; milestoneId: string | null; paymentIntentId: string; transferId: string | null;
  grossCents: number; customerFeeCents: number; commissionCents: number; netCents: number; status: PaymentStatus; createdAt: string;
}
export interface ProPayoutAccount {
  id: string; userId: string; stripeAccountId: string; onboardingStatus: string; kycStatus: string; payoutsEnabled: boolean; createdAt: string;
}
export interface Dispute { id: string; jobId: string; openedBy: string; reason: string; status: DisputeStatus; resolution: string | null; createdAt: string; resolvedAt: string | null; }
export interface Report { id: string; reporterId: string; targetType: string; targetId: string; reason: string; status: ReportStatus; createdAt: string; }
export interface Notification { id: string; userId: string; kind: string; text: string; jobId: string | null; read: boolean; smsSent: boolean; createdAt: string; }
export interface RefreshToken { id: string; userId: string; tokenHash: string; expiresAt: string; revokedAt: string | null; createdAt: string; }
export interface AdminAuditLog { id: string; adminId: string; action: string; targetType: string; targetId: string; detail: string | null; createdAt: string; }
// Phase A: individual talent profile (job-agnostic; see prisma/schema.prisma).
export interface TalentProfile {
  id: string; userId: string; headline: string | null; bio: string | null;
  skillsArray: string[]; categories: string[]; yearsExperience: number;
  availability: AvailabilityStatus; // Phase D: talent-set; employer search defaults to AVAILABLE only.
  serviceRadiusMiles: number; locationLat: number; locationLng: number; locationLabel: string;
  resumeStorageKey: string | null; resumeFileName: string | null; resumeUploadedAt: string | null; createdAt: string;
}
// Phase A: public business-directory listing — NOT a member account (see schema).
export interface DirectoryListing {
  id: string; businessName: string; slug: string; category: string;
  phone: string | null; address: string | null; area: string | null;
  city: string; state: string; website: string | null; source: string | null; sourceUrl: string | null;
  locationLat: number | null; locationLng: number | null;
  claimed: boolean; claimStatus: ClaimStatus; claimedByUserId: string | null; claimedAt: string | null; createdAt: string;
}
export interface DirectoryClaim {
  id: string; listingId: string; userId: string; note: string | null; status: DirectoryClaimStatus;
  createdAt: string; reviewedAt: string | null; reviewedByAdminId: string | null;
}
// Phase B: a talent's application to a JOB/CONTRACT post. Kept separate
// from Bid on purpose — applications may carry no price yet ("interested,
// discuss pay"), and bending bid-shaped money fields (commission,
// milestones, expiry) around them would touch the proven escrow path.
// Accepting one on a CONTRACT post creates a real ACCEPTED Bid (see
// lib/phase-b.ts) and the existing milestone/escrow flow runs unchanged
// from there; accepting one on a JOB post records a HIRE instead (Phase F
// — lib/phase-f.ts): no bid, no milestones, no escrow, no pay page. The
// resume is NOT copied here — the employer reads it from the talent's
// profile, so it stays current if the talent re-uploads.
export interface Application {
  id: string; jobId: string; talentId: string;
  coverNote: string; proposedAmountCents: number | null;
  status: ApplicationStatus; createdAt: string;
}
// Phase B: a fixed-price template for a simple, predictable job. A
// template, not a job — "Book now" creates a GIG JobPost at the fixed
// price plus an auto-ACCEPTED Bid from the owner (lib/phase-b.ts), and
// the normal escrow/completion flow runs unchanged. Pro-only in Phase B;
// the category allowlist lives in lib/config.ts (SERVICE_PACKAGE_CATEGORIES).
export interface ServicePackage {
  id: string; ownerId: string; category: string; title: string; description: string;
  fixedPriceCents: number; active: boolean; createdAt: string;
}

export interface StoreData {
  users: User[]; companyProfiles: CompanyProfile[]; talentProfiles: TalentProfile[];
  directoryListings: DirectoryListing[]; directoryClaims: DirectoryClaim[];
  applications: Application[]; servicePackages: ServicePackage[];
  contracts: Contract[]; talentInvitations: TalentInvitation[]; // Phase D
  jobPosts: JobPost[]; jobPrivateDetails: JobPrivateDetails[];
  appointments: Appointment[]; proAvailability: ProAvailability[]; bids: Bid[]; chatMessages: ChatMessage[];
  reviews: Review[]; paymentMilestones: PaymentMilestone[]; changeOrders: ChangeOrder[]; jobEvidence: JobEvidence[];
  payments: Payment[]; proPayoutAccounts: ProPayoutAccount[]; disputes: Dispute[]; reports: Report[];
  notifications: Notification[]; refreshTokens: RefreshToken[]; adminAuditLogs: AdminAuditLog[];
}
