/* eslint-disable jsx-a11y/alt-text */
import React from "react";
import { Document, Page, Text, View, StyleSheet, Image } from "@react-pdf/renderer";

export type InternshipLetterType = "OFFER" | "BONAFIDE" | "ATTENDANCE" | "COMPLETION";

export interface InternshipLetterProps {
  letterType: InternshipLetterType;
  company: {
    name: string;
    tagline: string;
    address: string;
    phone: string;
    email: string;
    website: string;
    gstin?: string;
    pan?: string;
  };
  logoSrc?: string;
  signatureSrc?: string;
  issueDate: string;
  applicationNo: string;
  candidateName: string;
  personNo: string;
  institution?: string | null;
  degree?: string | null;
  department?: string | null;
  registerNumber?: string | null;
  programTitle: string;
  duration: string;
  mode: string;
  isPaid: boolean;
  stipendAmount: number;
  startDate?: string | null;
  endDate?: string | null;
  mentorName?: string | null;
  attendanceSummary?: {
    totalLogged: number;
    presentDays: number;
    halfDays: number;
    leaveDays: number;
  };
  evaluation?: {
    totalScore?: number;
    grade?: string;
  } | null;
}

const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontFamily: "Helvetica",
    fontSize: 10.5,
    color: "#1E293B",
    lineHeight: 1.55,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "#0F172A",
    paddingBottom: 12,
    marginBottom: 20,
  },
  brandLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    maxWidth: "70%",
  },
  logo: {
    width: 44,
    height: 44,
    objectFit: "contain",
  },
  companyName: {
    fontSize: 14,
    fontFamily: "Helvetica-Bold",
    color: "#0F172A",
  },
  companyTagline: {
    fontSize: 8.5,
    color: "#D97706",
    fontFamily: "Helvetica-Bold",
  },
  companyMeta: {
    fontSize: 8,
    color: "#475569",
    marginTop: 2,
  },
  refBox: {
    textAlign: "right",
    fontSize: 8.5,
    color: "#475569",
  },
  title: {
    fontSize: 13.5,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    color: "#0F172A",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 18,
    textDecoration: "underline",
  },
  paragraph: {
    marginBottom: 11,
  },
  infoTable: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 4,
    marginVertical: 10,
    padding: 10,
    backgroundColor: "#F8FAFC",
  },
  infoRow: {
    flexDirection: "row",
    marginBottom: 4,
  },
  infoLabel: {
    width: "36%",
    fontFamily: "Helvetica-Bold",
    color: "#334155",
  },
  infoValue: {
    width: "64%",
    color: "#0F172A",
  },
  ndaBox: {
    borderWidth: 1,
    borderColor: "#F59E0B",
    backgroundColor: "#FFFBEB",
    padding: 9,
    marginVertical: 10,
    fontSize: 9.5,
  },
  footer: {
    marginTop: 28,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  signatureImg: {
    width: 95,
    height: 36,
    objectFit: "contain",
    marginBottom: 4,
  },
  signLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    color: "#0F172A",
  },
  signSub: {
    fontSize: 8.5,
    color: "#64748B",
  },
});

export function InternshipLetterPDFTemplate(props: InternshipLetterProps) {
  const {
    letterType,
    company,
    logoSrc,
    signatureSrc,
    issueDate,
    applicationNo,
    candidateName,
    personNo,
    institution,
    degree,
    department,
    registerNumber,
    programTitle,
    duration,
    mode,
    isPaid,
    stipendAmount,
    startDate,
    endDate,
    mentorName,
    attendanceSummary,
    evaluation,
  } = props;

  const headingMap: Record<InternshipLetterType, string> = {
    OFFER: "Internship Offer Letter",
    BONAFIDE: "Internship Bonafide Letter",
    ATTENDANCE: "Internship Attendance Certificate",
    COMPLETION: "Internship Completion Letter",
  };

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brandLeft}>
            {logoSrc ? <Image src={logoSrc} style={styles.logo} /> : null}
            <View>
              <Text style={styles.companyName}>{company.name}</Text>
              <Text style={styles.companyTagline}>{company.tagline}</Text>
              <Text style={styles.companyMeta}>{company.address}</Text>
              <Text style={styles.companyMeta}>
                Phone: {company.phone} | Email: {company.email} | {company.website}
              </Text>
              {(company.gstin?.trim() || company.pan?.trim()) ? (
                <Text style={styles.companyMeta}>
                  {[
                    company.gstin?.trim() ? `GSTIN: ${company.gstin.trim()}` : null,
                    company.pan?.trim() ? `PAN: ${company.pan.trim()}` : null,
                  ]
                    .filter(Boolean)
                    .join(" | ")}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.refBox}>
            <Text>Ref: {applicationNo}</Text>
            <Text>ID: {personNo}</Text>
            <Text>Date: {issueDate}</Text>
          </View>
        </View>

        <Text style={styles.title}>{headingMap[letterType]}</Text>

        {letterType === "OFFER" ? (
          <>
            <Text style={styles.paragraph}>Dear {candidateName},</Text>
            <Text style={styles.paragraph}>
              We are pleased to offer you an internship opportunity at{" "}
              {company.name}, Coimbatore, under the following terms:
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.paragraph}>
              To: The Principal / Head of Department / Placement Officer,{"\n"}
              {institution || "Concerned Educational Institution"}
            </Text>
            <Text style={styles.paragraph}>
              Subject: {headingMap[letterType]} — {candidateName}
              {registerNumber ? ` (Reg No: ${registerNumber})` : ""}
            </Text>
          </>
        )}

        <View style={styles.infoTable}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Candidate / Intern:</Text>
            <Text style={styles.infoValue}>
              {candidateName} ({personNo})
            </Text>
          </View>
          {(institution || degree || department) && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Institution / Dept:</Text>
              <Text style={styles.infoValue}>
                {[institution, degree, department].filter(Boolean).join(" | ")}
              </Text>
            </View>
          )}
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Program / Domain:</Text>
            <Text style={styles.infoValue}>{programTitle}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Duration &amp; Mode:</Text>
            <Text style={styles.infoValue}>
              {duration} ({mode.replace(/_/g, " ")})
            </Text>
          </View>
          {(startDate || endDate) && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Period:</Text>
              <Text style={styles.infoValue}>
                {startDate || "TBD"} to {endDate || "TBD"}
              </Text>
            </View>
          )}
          {letterType === "OFFER" && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Stipend:</Text>
              <Text style={styles.infoValue}>
                {isPaid && stipendAmount > 0
                  ? `INR ${stipendAmount.toLocaleString("en-IN")} per month`
                  : "Unpaid (INR 0 — Project & Training Internship)"}
              </Text>
            </View>
          )}
          {mentorName && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Assigned Mentor:</Text>
              <Text style={styles.infoValue}>{mentorName}</Text>
            </View>
          )}
        </View>

        {letterType === "OFFER" && (
          <>
            <View style={styles.ndaBox}>
              <Text style={{ fontFamily: "Helvetica-Bold", marginBottom: 3 }}>
                Confidentiality &amp; NDA Requirement:
              </Text>
              <Text>
                All customer design files, schematics, PCB layouts, firmware,
                BOMs, and internal robotics R&amp;D documentation accessed during
                this internship are strictly confidential property of{" "}
                {company.name} and its clients, and must not be copied or shared
                externally.
              </Text>
            </View>
            <Text style={styles.paragraph}>
              Please sign and confirm acceptance of this offer and the NDA terms
              on or before your joining date.
            </Text>
          </>
        )}

        {letterType === "BONAFIDE" && (
          <Text style={styles.paragraph}>
            This is to certify that {candidateName} is accepted/undergoing an
            academic/industrial internship at {company.name} in the domain of{" "}
            {programTitle}. This letter is issued upon request for submission to
            their institution.
          </Text>
        )}

        {letterType === "ATTENDANCE" && (
          <Text style={styles.paragraph}>
            This is to certify that {candidateName} has attended the{" "}
            {programTitle} internship at {company.name}. Recorded attendance:{" "}
            {attendanceSummary?.presentDays ?? 0} full day(s) present,{" "}
            {attendanceSummary?.halfDays ?? 0} half day(s), and{" "}
            {attendanceSummary?.leaveDays ?? 0} leave/holiday day(s) out of{" "}
            {attendanceSummary?.totalLogged ?? 0} logged session(s).
          </Text>
        )}

        {letterType === "COMPLETION" && (
          <Text style={styles.paragraph}>
            This is to certify that {candidateName} has successfully completed
            the {programTitle} internship at {company.name}
            {evaluation?.totalScore !== undefined
              ? ` with an overall evaluation score of ${evaluation.totalScore}/100 (Grade: ${evaluation.grade})`
              : ""}
            . We wish them every success in their future engineering endeavors.
          </Text>
        )}

        <View style={styles.footer}>
          <View>
            <Text style={styles.signSub}>Issued by {company.name}</Text>
            <Text style={styles.signSub}>Coimbatore, Tamil Nadu</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            {signatureSrc ? (
              <Image src={signatureSrc} style={styles.signatureImg} />
            ) : null}
            <Text style={styles.signLabel}>Authorized Signatory</Text>
            <Text style={styles.signSub}>{company.name}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
