/* eslint-disable jsx-a11y/alt-text */
import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Image,
  Svg,
  Path,
  Rect,
  Circle,
  Polygon,
  Line,
} from "@react-pdf/renderer";
import type {
  LetterBodyTemplate,
  LetterDocumentType,
  ResolvedPdfSignatory,
} from "@/lib/people/letterSettingsService";

export type OfficialLetterType = LetterDocumentType;
export type InternshipLetterType = LetterDocumentType;

export interface OfficialLetterCompanyProps {
  companyNameHeader: string;
  companyNameBody: string;
  cin: string;
  registeredOfficeAddress: string;
  communicationAddress: string;
  website: string;
  email: string;
  phone: string;
}

export interface SalaryBreakupRow {
  component: string;
  monthlyRupees: number;
  annualRupees: number;
}

export interface OfficialLetterPdfProps {
  documentType: OfficialLetterType;
  letterNo: string; // "DRAFT" on unapproved draft
  issueDateFormatted: string;
  verifyUrl?: string;
  qrDataUri?: string;
  isDraft: boolean;
  company: OfficialLetterCompanyProps;
  logoDataUri?: string;
  logoSvgXml?: string;
  signatories: ResolvedPdfSignatory[];
  template: LetterBodyTemplate;

  // Common person fields
  salutation: string;
  fullNameOnly: string;
  pronoun?: "he" | "she" | "they" | string | null;
  city?: string | null;

  // Internship offer & internship certificate fields
  registerNumber?: string | null;
  institution?: string | null;
  degree?: string | null;
  department?: string | null;
  yearOfStudy?: string | null;
  role?: string | null;
  durationWeeks?: number | null;
  startDateFormatted?: string | null;
  endDateFormatted?: string | null;
  modeLabel?: string | null;
  isPaid?: boolean;
  stipendAmount?: number | null;
  showModeRow?: boolean;
  showStipendRow?: boolean;
  ndaRequired?: boolean;
  projectsText?: string | null;
  projectSummary?: string | null;
  performanceText?: string | null;
  showPerformanceRow?: boolean;
  conductText?: string | null;

  // Full-time offer fields
  designation?: string | null;
  workLocation?: string | null;
  dateOfJoiningFormatted?: string | null;
  employmentType?: string | null;
  annualCtcDigits?: number | null;
  annualCtcWords?: string | null;
  probationPeriod?: string | null;
  noticePeriod?: string | null;
  reportingTo?: string | null;
  workingDaysHours?: string | null;
  acceptByFormatted?: string | null;
  salaryBreakupRows?: SalaryBreakupRow[];

  // Experience certificate fields
  employeeId?: string | null;
  joiningDateFormatted?: string | null;
  relievingDateFormatted?: string | null;
  isCurrentEmployee?: boolean;
}

const NAVY = "#1F2A44";
const ORANGE = "#E87722";
const BODY_TEXT = "#2D333E";
const GREY_META = "#525B6B";
const TABLE_BORDER = "#D9D9D9";
const TABLE_LABEL_BG = "#F5F6F8";

const styles = StyleSheet.create({
  page: {
    paddingTop: 22,
    paddingBottom: 52,
    paddingHorizontal: 36,
    fontFamily: "Helvetica",
    fontSize: 10.2,
    color: BODY_TEXT,
    lineHeight: 1.35,
    position: "relative",
    backgroundColor: "#FFFFFF",
  },
  watermarkLogoWrap: {
    position: "absolute",
    top: 265,
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.06,
  },
  watermarkLogo: {
    width: 255,
    height: 255,
    objectFit: "contain",
  },
  draftWatermarkWrap: {
    position: "absolute",
    top: 340,
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.14,
  },
  draftWatermarkText: {
    fontSize: 34,
    fontFamily: "Helvetica-Bold",
    color: "#DC2626",
    letterSpacing: 3,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  headerLogo: {
    width: 62, // ~22 mm
    height: 62,
    objectFit: "contain",
  },
  headerRight: {
    flex: 1,
  },
  companyHeaderName: {
    fontSize: 19,
    fontFamily: "Helvetica-Bold",
    color: NAVY,
    lineHeight: 1.12,
    marginBottom: 2,
  },
  headerMetaLine: {
    fontSize: 8.8,
    color: GREY_META,
    lineHeight: 1.28,
  },
  orangeRule: {
    borderBottomWidth: 1.5,
    borderBottomColor: ORANGE,
    marginTop: 6,
    marginBottom: 8,
  },
  dateRefRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 7,
    fontSize: 9.8,
    color: BODY_TEXT,
  },
  docTitle: {
    fontSize: 16.5,
    fontFamily: "Helvetica-Bold",
    color: NAVY,
    textAlign: "center",
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  toBlock: {
    marginBottom: 6,
    fontSize: 9.8,
    lineHeight: 1.3,
  },
  boldText: {
    fontFamily: "Helvetica-Bold",
    color: "#111827",
  },
  subjectLine: {
    fontFamily: "Helvetica-Bold",
    fontSize: 10,
    color: "#111827",
    marginBottom: 5,
  },
  greetingLine: {
    fontSize: 10,
    marginBottom: 4,
  },
  paragraph: {
    fontSize: 9.8,
    textAlign: "justify",
    lineHeight: 1.33,
    marginBottom: 5,
    color: BODY_TEXT,
  },
  table: {
    borderWidth: 0.8,
    borderColor: TABLE_BORDER,
    marginTop: 2,
    marginBottom: 6,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.8,
    borderBottomColor: TABLE_BORDER,
  },
  tableRowLast: {
    flexDirection: "row",
  },
  tableLabel: {
    width: "34%",
    backgroundColor: TABLE_LABEL_BG,
    paddingVertical: 3.1,
    paddingHorizontal: 6.5,
    borderRightWidth: 0.8,
    borderRightColor: TABLE_BORDER,
    fontFamily: "Helvetica-Bold",
    fontSize: 8.9,
    color: NAVY,
  },
  tableValue: {
    width: "66%",
    paddingVertical: 3.1,
    paddingHorizontal: 6.5,
    fontSize: 8.9,
    color: "#111827",
  },
  signAndQrRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: 5,
  },
  signatoriesContainerSingle: {
    width: "60%",
  },
  signatoriesContainerBoth: {
    width: "67%",
    flexDirection: "row",
    gap: 10,
  },
  signBlock: {
    flex: 1,
  },
  signatureImg: {
    width: 128, // ~45 mm at 72 pt/in, preserves aspect ratio
    objectFit: "contain",
    marginVertical: 2,
  },
  signatureImgSmall: {
    width: 120,
    objectFit: "contain",
    marginVertical: 2,
  },
  signaturePlaceholderBox: {
    borderWidth: 0.8,
    borderColor: "#CBD5E1",
    borderStyle: "dashed",
    paddingVertical: 6,
    paddingHorizontal: 6,
    marginVertical: 3,
    backgroundColor: "#F8FAFC",
  },
  signaturePlaceholderText: {
    fontSize: 7.5,
    color: "#64748B",
    fontFamily: "Helvetica-Oblique",
  },
  signName: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    color: NAVY,
    lineHeight: 1.22,
  },
  signSub: {
    fontSize: 8.3,
    color: BODY_TEXT,
    lineHeight: 1.22,
  },
  qrCol: {
    width: "31%",
    alignItems: "flex-end",
  },
  qrImg: {
    width: 60, // ~21-22 mm
    height: 60,
    marginBottom: 2,
  },
  qrCaption: {
    fontSize: 6.5,
    color: GREY_META,
    textAlign: "right",
    lineHeight: 1.18,
  },
  footerAbs: {
    position: "absolute",
    bottom: 11,
    left: 36,
    right: 36,
  },
  footerRule: {
    borderTopWidth: 0.75,
    borderTopColor: "#CBD5E1",
    paddingTop: 3.5,
  },
  footerRegLine: {
    fontSize: 7.8,
    color: GREY_META,
    textAlign: "center",
    lineHeight: 1.22,
  },
  microtextLine: {
    fontSize: 5.6,
    color: "#9CA3AF",
    textAlign: "center",
    marginTop: 1.5,
  },
  annexHeader: {
    flexDirection: "row",
    borderBottomWidth: 0.8,
    borderBottomColor: TABLE_BORDER,
    backgroundColor: TABLE_LABEL_BG,
  },
});

export function getPronounForms(pronoun?: string | null) {
  const p = String(pronoun || "they").toLowerCase();
  if (p === "he") return { subj: "he", obj: "him", poss: "his" };
  if (p === "she") return { subj: "she", obj: "her", poss: "her" };
  return { subj: "they", obj: "them", poss: "their" };
}

export function interpolateLetterTemplate(
  template: string,
  vars: Record<string, string>
): string {
  const cleaned = String(template || "")
    .replace(/\\u2013/g, "–")
    .replace(/\\u2019/g, "’")
    .replace(/\\u00b7/g, "·");
  return cleaned.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) =>
    vars[key] !== undefined ? vars[key] : `{${key}}`
  );
}

function renderInlineBoldParagraph(text: string) {
  const parts = String(text || "").split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <Text key={idx} style={styles.boldText}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function parseAttr(attrs: string, name: string): string | undefined {
  const m = attrs.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, "i"));
  return m?.[1];
}

function RenderSimpleSvgLogo({
  svgXml,
  width,
  height,
}: {
  svgXml: string;
  width: number;
  height: number;
}) {
  const viewBox =
    svgXml.match(/viewBox\s*=\s*["']([^"']+)["']/i)?.[1] || "0 0 100 100";
  const nodes: React.ReactNode[] = [];
  let keyIdx = 0;

  const tagRegex = /<(path|rect|circle|polygon|line)\b([^>]*)\/?\s*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(svgXml)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = match[2];
    const fill = parseAttr(attrs, "fill") || "#1F2A44";
    const stroke = parseAttr(attrs, "stroke");
    const strokeWidth = parseAttr(attrs, "stroke-width");

    if (tag === "path") {
      const d = parseAttr(attrs, "d");
      if (d) {
        nodes.push(
          <Path
            key={keyIdx++}
            d={d}
            fill={fill === "none" ? undefined : fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
        );
      }
    } else if (tag === "rect") {
      nodes.push(
        <Rect
          key={keyIdx++}
          x={parseAttr(attrs, "x") || "0"}
          y={parseAttr(attrs, "y") || "0"}
          width={parseAttr(attrs, "width") || "10"}
          height={parseAttr(attrs, "height") || "10"}
          rx={parseAttr(attrs, "rx")}
          fill={fill === "none" ? undefined : fill}
          stroke={stroke}
        />
      );
    } else if (tag === "circle") {
      nodes.push(
        <Circle
          key={keyIdx++}
          cx={parseAttr(attrs, "cx") || "0"}
          cy={parseAttr(attrs, "cy") || "0"}
          r={parseAttr(attrs, "r") || "5"}
          fill={fill === "none" ? undefined : fill}
          stroke={stroke}
        />
      );
    } else if (tag === "polygon") {
      const points = parseAttr(attrs, "points");
      if (points) {
        nodes.push(
          <Polygon
            key={keyIdx++}
            points={points}
            fill={fill === "none" ? undefined : fill}
            stroke={stroke}
          />
        );
      }
    } else if (tag === "line") {
      nodes.push(
        <Line
          key={keyIdx++}
          x1={parseAttr(attrs, "x1") || "0"}
          y1={parseAttr(attrs, "y1") || "0"}
          x2={parseAttr(attrs, "x2") || "10"}
          y2={parseAttr(attrs, "y2") || "10"}
          stroke={stroke || "#1F2A44"}
          strokeWidth={strokeWidth || "1"}
        />
      );
    }
  }

  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      {nodes}
    </Svg>
  );
}

function LetterHeaderAndWatermark(props: {
  company: OfficialLetterCompanyProps;
  logoDataUri?: string;
  logoSvgXml?: string;
  isDraft: boolean;
}) {
  const { company, logoDataUri, logoSvgXml, isDraft } = props;
  return (
    <>
      <View style={styles.watermarkLogoWrap}>
        {logoSvgXml ? (
          <RenderSimpleSvgLogo svgXml={logoSvgXml} width={255} height={255} />
        ) : logoDataUri ? (
          <Image src={logoDataUri} style={styles.watermarkLogo} />
        ) : null}
      </View>

      {isDraft ? (
        <View style={styles.draftWatermarkWrap}>
          <Text style={styles.draftWatermarkText}>DRAFT – NOT VALID</Text>
        </View>
      ) : null}

      <View style={styles.headerRow}>
        {logoSvgXml ? (
          <RenderSimpleSvgLogo svgXml={logoSvgXml} width={62} height={62} />
        ) : logoDataUri ? (
          <Image src={logoDataUri} style={styles.headerLogo} />
        ) : null}
        <View style={styles.headerRight}>
          <Text style={styles.companyHeaderName}>{company.companyNameHeader}</Text>
          <Text style={styles.headerMetaLine}>CIN: {company.cin}</Text>
          <Text style={styles.headerMetaLine}>{company.communicationAddress}</Text>
          <Text style={styles.headerMetaLine}>
            {[company.website, company.email, company.phone].filter(Boolean).join(" | ")}
          </Text>
        </View>
      </View>
      <View style={styles.orangeRule} />
    </>
  );
}

function LetterFooter(props: {
  company: OfficialLetterCompanyProps;
  letterNo: string;
  fullName: string;
  isDraft: boolean;
}) {
  const { company, letterNo, fullName, isDraft } = props;
  const microLabel = isDraft
    ? `DRAFT · ${fullName} · ${company.companyNameBody}`
    : `${letterNo} · ${fullName} · ${company.companyNameBody} · ${letterNo} · ${fullName} · ${company.companyNameBody}`;

  return (
    <View style={styles.footerAbs}>
      <View style={styles.footerRule}>
        <Text style={styles.footerRegLine}>
          {company.companyNameHeader} | CIN: {company.cin} | Regd. Office:{" "}
          {company.registeredOfficeAddress}
        </Text>
        <Text style={styles.microtextLine}>{microLabel}</Text>
      </View>
    </View>
  );
}

export function InternshipLetterPDFTemplate(props: OfficialLetterPdfProps) {
  const {
    documentType,
    letterNo,
    issueDateFormatted,
    verifyUrl,
    qrDataUri,
    isDraft,
    company,
    logoDataUri,
    logoSvgXml,
    signatories,
    template,
    salutation,
    fullNameOnly,
    pronoun,
    city,
    registerNumber,
    institution,
    degree,
    department,
    yearOfStudy,
    role,
    durationWeeks,
    startDateFormatted,
    endDateFormatted,
    modeLabel,
    isPaid,
    stipendAmount,
    showModeRow,
    showStipendRow,
    ndaRequired = true,
    projectsText,
    projectSummary,
    performanceText,
    showPerformanceRow,
    conductText,
    designation,
    workLocation,
    dateOfJoiningFormatted,
    employmentType,
    annualCtcDigits,
    annualCtcWords,
    probationPeriod,
    noticePeriod,
    reportingTo,
    workingDaysHours,
    acceptByFormatted,
    salaryBreakupRows,
    employeeId,
    joiningDateFormatted,
    relievingDateFormatted,
    isCurrentEmployee,
  } = props;

  const fullName = [salutation?.trim(), fullNameOnly?.trim()]
    .filter(Boolean)
    .join(" ");
  const institutionFull = city?.trim() && institution?.trim()
    ? `${institution.trim()}, ${city.trim()}`
    : (institution || "").trim();
  const programmeDept = [degree?.trim(), department?.trim()]
    .filter(Boolean)
    .join(", ");
  const periodWeeksText = `${durationWeeks || 0} Weeks, commencing from ${startDateFormatted || ""}`;
  const rangePeriodText = `${startDateFormatted || ""} to ${endDateFormatted || ""}`;
  const pronounForms = getPronounForms(pronoun);
  const annexureSentence =
    salaryBreakupRows && salaryBreakupRows.length > 0
      ? "Your detailed salary structure is given in Annexure A. "
      : "";
  const employmentTenseClause = isCurrentEmployee
    ? "is currently employed with"
    : "was employed with";
  const employmentPeriodClause = isCurrentEmployee
    ? `since ${joiningDateFormatted || ""}`
    : `from ${joiningDateFormatted || ""} to ${relievingDateFormatted || ""}`;

  const ctcFormatted =
    annualCtcDigits !== undefined && annualCtcDigits !== null
      ? `Rs. ${Number(annualCtcDigits).toLocaleString("en-IN")}${
          annualCtcWords ? ` (${annualCtcWords})` : ""
        }`
      : "";

  const vars: Record<string, string> = {
    companyNameHeader: company.companyNameHeader,
    companyNameBody: company.companyNameBody,
    cin: company.cin,
    registeredOfficeAddress: company.registeredOfficeAddress,
    salutation: salutation?.trim() || "",
    name: fullNameOnly?.trim() || "",
    fullName,
    fullStudentName: fullName,
    registerNumber: registerNumber || "",
    regNo: registerNumber || "",
    institution: institutionFull,
    city: city || "",
    degree: degree || "",
    department: department || "",
    yearOfStudy: yearOfStudy || "",
    role: role || designation || "",
    designation: designation || role || "",
    durationWeeks: String(durationWeeks || ""),
    startDate: startDateFormatted || "",
    endDate: endDateFormatted || "",
    period: periodWeeksText,
    letterNo: isDraft ? "DRAFT" : letterNo,
    issueDate: issueDateFormatted,
    projectSummary: projectSummary || projectsText || "assigned engineering projects",
    conduct: conductText || "good professional conduct and dedication",
    pronounSubj: pronounForms.subj,
    pronounObj: pronounForms.obj,
    pronounPoss: pronounForms.poss,
    employeeId: employeeId || "",
    joiningDate: joiningDateFormatted || dateOfJoiningFormatted || "",
    relievingDate: isCurrentEmployee ? "Till date" : relievingDateFormatted || "",
    employmentTenseClause,
    employmentPeriodClause,
    acceptBy: acceptByFormatted || "",
    annexureSentence,
  };

  const titleText = interpolateLetterTemplate(template.title, vars);
  const subjectText = interpolateLetterTemplate(template.subject, vars);
  const para1Text = interpolateLetterTemplate(template.para1, vars);
  const para2Text = interpolateLetterTemplate(template.para2, vars);
  const confText = interpolateLetterTemplate(template.confidentialityLine, vars);
  const noteText = interpolateLetterTemplate(template.noteLine, vars);
  const closingText = interpolateLetterTemplate(template.closingLine, vars);

  let tableRows: Array<{ label: string; value: string }> = [];

  if (documentType === "INTERNSHIP_OFFER") {
    tableRows = [
      { label: "Student Name", value: fullName },
      { label: "Register Number", value: registerNumber || "" },
      { label: "Institution", value: institutionFull },
      { label: "Programme / Department", value: `${degree || ""} – ${department || ""}` },
      { label: "Year of Study", value: yearOfStudy || "" },
      { label: "Role", value: role || "" },
      { label: "Internship Period", value: periodWeeksText },
    ];
    if (showModeRow && modeLabel) {
      tableRows.push({ label: "Mode", value: modeLabel });
    }
    if (showStipendRow) {
      tableRows.push({
        label: "Stipend",
        value:
          isPaid && Number(stipendAmount || 0) > 0
            ? `Rs. ${Number(stipendAmount).toLocaleString("en-IN")} / month`
            : "Unpaid",
      });
    }
  } else if (documentType === "FULL_TIME_OFFER") {
    tableRows = [
      { label: "Name", value: fullName },
      { label: "Designation", value: designation || "" },
      { label: "Department", value: department || "" },
      { label: "Work Location", value: workLocation || "Coimbatore" },
      { label: "Date of Joining", value: dateOfJoiningFormatted || "" },
      { label: "Employment Type", value: employmentType || "Full-time" },
      { label: "Annual CTC", value: ctcFormatted },
      { label: "Probation Period", value: probationPeriod || "6 Months" },
      { label: "Notice Period", value: noticePeriod || "60 Days" },
      { label: "Reporting To", value: reportingTo || "" },
      { label: "Working Days / Hours", value: workingDaysHours || "Monday to Saturday, 9:30 AM – 6:00 PM" },
    ];
  } else if (documentType === "INTERNSHIP_CERTIFICATE") {
    tableRows = [
      { label: "Name", value: fullName },
      { label: "Register Number", value: registerNumber || "" },
      { label: "Institution", value: institutionFull },
      { label: "Role", value: role || "" },
      { label: "Period", value: rangePeriodText },
      { label: "Duration", value: `${durationWeeks || 0} Weeks` },
      { label: "Project(s)", value: projectsText || projectSummary || "" },
    ];
    if (showPerformanceRow && performanceText) {
      tableRows.push({ label: "Performance", value: performanceText });
    }
  } else if (documentType === "EXPERIENCE_CERTIFICATE") {
    tableRows = [
      { label: "Name", value: fullName },
      { label: "Employee ID", value: employeeId || "" },
      { label: "Designation", value: designation || "" },
      { label: "Department", value: department || "" },
      { label: "Date of Joining", value: joiningDateFormatted || "" },
      {
        label: "Date of Relieving",
        value: isCurrentEmployee ? "Till date (Currently Employed)" : relievingDateFormatted || "",
      },
    ];
  }

  const isBothSignatories = signatories.length > 1;
  const displayRef = isDraft ? "DRAFT (Unnumbered)" : letterNo;
  const hasAnnexure =
    documentType === "FULL_TIME_OFFER" &&
    Array.isArray(salaryBreakupRows) &&
    salaryBreakupRows.length > 0;

  return (
    <Document
      title={`${titleText} - ${displayRef}`}
      author={company.companyNameBody}
      subject={displayRef}
      creator="Tamizh Tech ERP"
      producer="Tamizh Tech ERP Official Letter Engine"
    >
      <Page size="A4" wrap={false} style={styles.page}>
        <LetterHeaderAndWatermark
          company={company}
          logoDataUri={logoDataUri}
          logoSvgXml={logoSvgXml}
          isDraft={isDraft}
        />

        {/* Date & Ref */}
        <View style={styles.dateRefRow}>
          <Text>
            <Text style={styles.boldText}>Date:</Text> {issueDateFormatted}
          </Text>
          <Text>
            <Text style={styles.boldText}>Ref:</Text> {displayRef}
          </Text>
        </View>

        <Text style={styles.docTitle}>{titleText}</Text>

        {/* Addressee Block */}
        {documentType === "INTERNSHIP_OFFER" && (
          <View style={styles.toBlock}>
            <Text style={styles.boldText}>To</Text>
            <Text>{fullName}</Text>
            <Text>
              {yearOfStudy} – {programmeDept}
            </Text>
            <Text>{institutionFull}</Text>
          </View>
        )}

        {documentType === "FULL_TIME_OFFER" && (
          <View style={styles.toBlock}>
            <Text style={styles.boldText}>To</Text>
            <Text>{city ? `${fullName}, ${city}` : fullName}</Text>
          </View>
        )}

        {(documentType === "INTERNSHIP_CERTIFICATE" ||
          documentType === "EXPERIENCE_CERTIFICATE") && (
          <Text style={[styles.subjectLine, { color: NAVY, marginBottom: 6 }]}>
            To Whom It May Concern
          </Text>
        )}

        {(documentType === "INTERNSHIP_OFFER" || documentType === "FULL_TIME_OFFER") && (
          <>
            <Text style={styles.subjectLine}>{subjectText}</Text>
            <Text style={styles.greetingLine}>Dear {fullName},</Text>
          </>
        )}

        {/* Para 1 */}
        <Text style={styles.paragraph}>{renderInlineBoldParagraph(para1Text)}</Text>

        {/* Details Table */}
        <View style={styles.table}>
          {tableRows.map((row, i) => (
            <View
              key={row.label}
              style={
                i === tableRows.length - 1 ? styles.tableRowLast : styles.tableRow
              }
            >
              <Text style={styles.tableLabel}>{row.label}</Text>
              <Text style={styles.tableValue}>{row.value}</Text>
            </View>
          ))}
        </View>

        {/* Para 2 */}
        {para2Text.trim() ? (
          <Text style={styles.paragraph}>{renderInlineBoldParagraph(para2Text)}</Text>
        ) : null}

        {/* Confidentiality Clause */}
        {(documentType === "FULL_TIME_OFFER" || (ndaRequired && confText.trim())) &&
        confText.trim() ? (
          <Text style={styles.paragraph}>{renderInlineBoldParagraph(confText)}</Text>
        ) : null}

        {/* Note / Acceptance */}
        {noteText.trim() ? (
          <Text style={styles.paragraph}>{renderInlineBoldParagraph(noteText)}</Text>
        ) : null}

        {/* Closing Wish */}
        {closingText.trim() ? (
          <Text style={styles.paragraph}>{renderInlineBoldParagraph(closingText)}</Text>
        ) : null}

        {/* Signatories + Bottom-Right QR (No QR & No real signature PNG on drafts!) */}
        <View style={styles.signAndQrRow}>
          <View
            style={
              isBothSignatories
                ? styles.signatoriesContainerBoth
                : styles.signatoriesContainerSingle
            }
          >
            {signatories.map((sig, idx) => (
              <View key={sig.id} style={styles.signBlock}>
                <Text style={{ fontSize: 9.5 }}>
                  {idx === 0 ? "Yours sincerely," : " "}
                </Text>
                {isDraft ? (
                  <View style={styles.signaturePlaceholderBox}>
                    <Text style={styles.signaturePlaceholderText}>
                      [Signature applied on approval]
                    </Text>
                  </View>
                ) : sig.signatureDataUri ? (
                  <Image
                    src={sig.signatureDataUri}
                    style={
                      isBothSignatories
                        ? styles.signatureImgSmall
                        : styles.signatureImg
                    }
                  />
                ) : (
                  <View style={{ height: 32 }} />
                )}
                <Text style={styles.signName}>{sig.name}</Text>
                <Text style={styles.signSub}>{sig.designation}</Text>
                <Text style={styles.signSub}>{sig.line3}</Text>
                <Text style={styles.signSub}>{sig.line4}</Text>
              </View>
            ))}
          </View>

          <View style={styles.qrCol}>
            {!isDraft && qrDataUri ? (
              <>
                <Image src={qrDataUri} style={styles.qrImg} />
                <Text style={styles.qrCaption}>Verify: {verifyUrl}</Text>
                <Text style={styles.qrCaption}>Ref: {letterNo}</Text>
              </>
            ) : (
              <Text style={styles.qrCaption}>QR verification generated on approval</Text>
            )}
          </View>
        </View>

        <LetterFooter
          company={company}
          letterNo={displayRef}
          fullName={fullName}
          isDraft={isDraft}
        />
      </Page>

      {/* Optional Annexure A Page (FULL_TIME_OFFER only when salary breakup entered) */}
      {hasAnnexure ? (
        <Page size="A4" wrap={false} style={styles.page}>
          <LetterHeaderAndWatermark
            company={company}
            logoDataUri={logoDataUri}
            logoSvgXml={logoSvgXml}
            isDraft={isDraft}
          />
          <View style={styles.dateRefRow}>
            <Text>
              <Text style={styles.boldText}>Date:</Text> {issueDateFormatted}
            </Text>
            <Text>
              <Text style={styles.boldText}>Ref:</Text> {displayRef}
            </Text>
          </View>
          <Text style={styles.docTitle}>ANNEXURE A – COMPENSATION STRUCTURE</Text>
          <Text style={styles.paragraph}>
            Compensation breakup for <Text style={styles.boldText}>{fullName}</Text> (
            {designation || ""}) at {company.companyNameBody}:
          </Text>
          <View style={styles.table}>
            <View style={styles.annexHeader}>
              <Text style={[styles.tableLabel, { width: "50%" }]}>Component</Text>
              <Text style={[styles.tableLabel, { width: "25%", textAlign: "right" }]}>
                Monthly (Rs.)
              </Text>
              <Text
                style={[
                  styles.tableLabel,
                  { width: "25%", textAlign: "right", borderRightWidth: 0 },
                ]}
              >
                Annual (Rs.)
              </Text>
            </View>
            {(salaryBreakupRows || []).map((row, idx, arr) => (
              <View
                key={idx}
                style={idx === arr.length - 1 ? styles.tableRowLast : styles.tableRow}
              >
                <Text style={[styles.tableValue, { width: "50%", borderRightWidth: 0.8, borderRightColor: TABLE_BORDER }]}>
                  {row.component}
                </Text>
                <Text style={[styles.tableValue, { width: "25%", textAlign: "right", borderRightWidth: 0.8, borderRightColor: TABLE_BORDER }]}>
                  {Number(row.monthlyRupees || 0).toLocaleString("en-IN")}
                </Text>
                <Text style={[styles.tableValue, { width: "25%", textAlign: "right" }]}>
                  {Number(row.annualRupees || 0).toLocaleString("en-IN")}
                </Text>
              </View>
            ))}
          </View>
          <LetterFooter
            company={company}
            letterNo={displayRef}
            fullName={fullName}
            isDraft={isDraft}
          />
        </Page>
      ) : null}
    </Document>
  );
}
