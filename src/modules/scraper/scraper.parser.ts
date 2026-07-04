import { PropertyDetail } from './entities/property-detail.entity';

/**
 * Pure parsing of the Caixa detail page into a flattened PropertyDetail.
 *
 * The page renders data as label/value text plus a photo gallery and PDF links.
 * Extraction is label-based (over the page's visible text) rather than CSS-based
 * so it survives markup tweaks. The set of labels below is the single place to
 * adapt when Caixa changes wording — mirroring HEADER_MAP in imports.service.ts.
 *
 * NOTE: the exact Caixa labels must be confirmed against a live page (the host
 * running this was IP-blocked by the Caixa WAF during development). The parsers
 * are defensive: an unmatched field becomes null and is reported as a warning,
 * never throwing.
 */

export interface ParsedDetail {
  detail: Partial<PropertyDetail>;
  imageUrls: string[];
  warnings: string[];
}

/** Raw material collected from the page by the browser. */
export interface PageSnapshot {
  bodyText: string;
  links: string[];
  imageUrls: string[];
}

// --- Primitive parsers ---

/** "R$ 1.064.267,70" | "1.064.267,70" → 1064267.70 */
export function parseBrMoney(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/r\$/i, '').trim();
  if (cleaned === '') return null;
  const n = Number(cleaned.replace(/\./g, '').replace(',', '.'));
  return Number.isNaN(n) ? null : n;
}

/** "76,32" | "76.32" → 76.32 (area in m²) */
export function parseArea(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (cleaned === '') return null;
  // Areas in the description use dot decimals ("111.70"); avoid the BR thousands rule.
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;
  const n = Number(normalized);
  return Number.isNaN(n) ? null : n;
}

/** "5" | "5%" → 5 */
export function parsePercent(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw.replace('%', '').replace(',', '.').trim());
  return Number.isNaN(n) ? null : n;
}

/** "20/08/2026 às 10h00" | "20/08/2026" → Date (UTC midnight if no time) */
export function parseBrDateTime(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const m = /(\d{2})\/(\d{2})\/(\d{4})(?:\D+(\d{1,2})h(\d{2}))?/.exec(raw);
  if (!m) return null;
  const [, dd, mm, yyyy, hh, min] = m;
  const iso = `${yyyy}-${mm}-${dd}T${(hh ?? '00').padStart(2, '0')}:${min ?? '00'}:00-03:00`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function parseInteger(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = /-?\d+/.exec(raw);
  return m ? parseInt(m[0], 10) : null;
}

/** Returns the text after `label:` up to the end of the line. */
export function extractLabel(text: string, label: string): string | null {
  const re = new RegExp(
    `${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:?\\s*([^\\n]+)`,
    'i',
  );
  const m = re.exec(text);
  return m ? m[1].trim() : null;
}

/**
 * Parses the Caixa free-text description, e.g.
 * "Casa, 111.70 de área total, 111.70 de área privativa, 300.00 de área do
 *  terreno, 1 qto(s), a.serv, WC, 1 sala(s), cozinha, 1 vaga(s) de garagem."
 * This is the same string stored in properties.description, so it is reliable.
 */
export function parseDescription(desc: string | null | undefined): {
  propertyType: string | null;
  totalArea: number | null;
  privateArea: number | null;
  landArea: number | null;
  rooms: number | null;
  parkingSpots: number | null;
} {
  const out = {
    propertyType: null as string | null,
    totalArea: null as number | null,
    privateArea: null as number | null,
    landArea: null as number | null,
    rooms: null as number | null,
    parkingSpots: null as number | null,
  };
  if (!desc) return out;

  const firstField = desc.split(',')[0]?.trim();
  if (firstField) out.propertyType = firstField;

  const total = /([\d.,]+)\s*de\s*área\s*total/i.exec(desc);
  if (total) out.totalArea = parseArea(total[1]);
  const priv = /([\d.,]+)\s*de\s*área\s*privativa/i.exec(desc);
  if (priv) out.privateArea = parseArea(priv[1]);
  const land = /([\d.,]+)\s*de\s*área\s*do\s*terreno/i.exec(desc);
  if (land) out.landArea = parseArea(land[1]);

  const qto = /(\d+)\s*qto/i.exec(desc);
  if (qto) out.rooms = parseInt(qto[1], 10);
  const vaga = /(\d+)\s*vaga/i.exec(desc);
  if (vaga) out.parkingSpots = parseInt(vaga[1], 10);

  return out;
}

// --- Detail-page field map (label → field + parser) ---

type FieldParser = (raw: string) => unknown;

interface FieldSpec {
  label: string;
  field: keyof PropertyDetail;
  parse: FieldParser;
}

const text: FieldParser = (r) => r.trim() || null;

/** Adapt here when Caixa changes wording. Labels are matched case-insensitively. */
const FIELD_SPECS: FieldSpec[] = [
  { label: 'Tipo de imóvel', field: 'propertyType', parse: text },
  { label: 'Situação', field: 'situation', parse: text },
  { label: 'Modalidade de venda', field: 'saleModality', parse: text },
  { label: 'Número do item', field: 'itemNumber', parse: text },
  { label: 'Edital', field: 'editalNumber', parse: text },
  { label: 'Leiloeiro', field: 'auctioneer', parse: text },
  {
    label: 'Inscrição imobiliária',
    field: 'propertyRegistration',
    parse: text,
  },
  { label: 'Comarca', field: 'registryOffice', parse: text },
  { label: 'Ofício', field: 'registryOffice', parse: text },
  { label: 'Matrícula', field: 'registrationNumber', parse: text },
  { label: 'Endereço', field: 'address', parse: text },
  {
    label: 'Valor de avaliação',
    field: 'appraisalValue',
    parse: parseBrMoney,
  },
  {
    label: 'Valor mínimo de venda 1º Leilão',
    field: 'firstAuctionValue',
    parse: parseBrMoney,
  },
  {
    label: 'Valor mínimo de venda 2º Leilão',
    field: 'secondAuctionValue',
    parse: parseBrMoney,
  },
];

const PAYMENT_FLAGS: { field: keyof PropertyDetail; needle: RegExp }[] = [
  { field: 'allowsFinancing', needle: /financiamento/i },
  { field: 'allowsFgts', needle: /fgts/i },
  { field: 'allowsInstallment', needle: /parcelamento/i },
  { field: 'allowsConsortium', needle: /cons[óo]rcio/i },
];

export function parseDetailPage(
  snapshot: PageSnapshot,
  propertyNumber: string,
  sourceUrl: string,
): ParsedDetail {
  const warnings: string[] = [];
  const body = snapshot.bodyText;
  const detail: Partial<PropertyDetail> = {
    propertyNumber,
    sourceUrl,
    title:
      body
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.length > 0) ?? null,
    description: extractLabel(body, 'Descrição'),
    scrapedAt: new Date(),
  };

  for (const spec of FIELD_SPECS) {
    const raw = extractLabel(body, spec.label);
    if (raw === null) {
      warnings.push(`campo "${spec.label}" não encontrado`);
      continue;
    }
    (detail as Record<string, unknown>)[spec.field] = spec.parse(raw);
  }

  // Auction dates (e.g. "1º Leilão - 20/08/2026 às 10h00")
  const first = /1[ºo]\s*Leil[ãa]o[^\d]*(\d{2}\/\d{2}\/\d{4}[^\n]*)/i.exec(
    body,
  );
  if (first) detail.firstAuctionDate = parseBrDateTime(first[1]);
  const second = /2[ºo]\s*Leil[ãa]o[^\d]*(\d{2}\/\d{2}\/\d{4}[^\n]*)/i.exec(
    body,
  );
  if (second) detail.secondAuctionDate = parseBrDateTime(second[1]);

  // Payment flags — presence in a "Formas de pagamento" style listing.
  for (const flag of PAYMENT_FLAGS) {
    (detail as Record<string, unknown>)[flag.field] = flag.needle.test(body);
  }
  detail.unoccupied = /desocupado/i.test(detail.situation ?? '');

  // Enrich areas/rooms/type from the free-text description (reliable format).
  const fromDesc = parseDescription(detail.description);
  detail.propertyType ??= fromDesc.propertyType;
  detail.totalArea = fromDesc.totalArea;
  detail.privateArea = fromDesc.privateArea;
  detail.landArea = fromDesc.landArea;
  detail.rooms = fromDesc.rooms;
  detail.parkingSpots = fromDesc.parkingSpots;

  // PDF attachments. Note the matrícula URL also lives under /editais/, so it
  // must be matched (and excluded) before the edital.
  const pdfs = snapshot.links.filter((h) => /\.pdf($|\?)/i.test(h));
  detail.registrationPdfUrl = pdfs.find((h) => /matricula/i.test(h)) ?? null;
  detail.salesRulesPdfUrl = pdfs.find((h) => /regra/i.test(h)) ?? null;
  detail.editalPdfUrl =
    pdfs.find(
      (h) =>
        h !== detail.registrationPdfUrl &&
        h !== detail.salesRulesPdfUrl &&
        /edita/i.test(h),
    ) ?? null;

  return { detail, imageUrls: snapshot.imageUrls, warnings };
}
