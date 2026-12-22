import * as XLSX from 'xlsx';
import { Detainee } from '../types';

export interface ExcelImportResult {
  records: Detainee[];
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  sheetName: string;
}

type FieldKey =
  | 'id'
  | 'status'
  | 'releaseDate'
  | 'transferPrison'
  | 'transferDate'
  | 'detainedForUnit'
  | 'crimeType'
  | 'detentionDate'
  | 'detentionCell'
  | 'firstName'
  | 'fatherName'
  | 'lastName'
  | 'fullName'
  | 'motherName'
  | 'placeOfBirth'
  | 'dateOfBirth'
  | 'gender'
  | 'nationality'
  | 'phoneNumber'
  | 'previousAddress'
  | 'recordDate'
  | 'notes'
  | 'createdAt';

/**
 * Normalizes Arabic/English header labels for resilient matching
 */
function normalizeHeader(input: string): string {
  return String(input || '')
    .replace(/[\u200B-\u200F\uFEFF]/g, '') // strip invisible bidi / BOM chars
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeNamePart(input: string): string {
  return normalizeHeader(input);
}

const HEADER_ALIASES: Array<[FieldKey, string[]]> = [
  ['id', ['معرف السجل', 'المعرف', 'رقم السجل', 'id', 'record id', 'recordid']],
  ['status', ['حالة الموقوف', 'الحالة', 'وضع الموقوف', 'status']],
  ['releaseDate', ['تاريخ إخلاء السبيل', 'تاريخ اخلاء السبيل', 'تاريخ الاخلاء', 'release date', 'releasedate']],
  ['transferPrison', ['السجن المنقول إليه', 'السجن المنقول اليه', 'اسم السجن', 'السجن', 'transfer prison', 'transferprison']],
  ['transferDate', ['تاريخ النقل للسجن', 'تاريخ النقل الى السجن', 'تاريخ النقل', 'transfer date', 'transferdate']],
  ['detainedForUnit', ['موقوف لصالح', 'القطعة', 'الجهة الطالبة', 'الوحدة', 'detained for unit', 'detainedforunit', 'unit']],
  ['crimeType', ['نوع الجرم', 'الجرم', 'التهمة', 'crime type', 'crimetype', 'crime']],
  ['detentionDate', ['تاريخ التوقيف', 'detention date', 'detentiondate']],
  ['detentionCell', ['نظارة التوقيف', 'النظارة', 'مكان التوقيف', 'detention cell', 'detentioncell', 'cell']],
  ['firstName', ['اسم الموقوف', 'الاسم الأول', 'الاسم الاول', 'الاسم الشخصي', 'الاسم', 'first name', 'firstname']],
  ['fatherName', ['اسم الاب', 'اسم الأب', 'الاب', 'الأب', 'father name', 'fathername']],
  ['lastName', ['الشهرة', 'الكنية', 'اسم العائلة', 'العائلة', 'last name', 'lastname', 'surname']],
  ['fullName', ['الاسم الكامل', 'الاسم الثلاثي', 'الاسم والشهرة', 'full name', 'fullname']],
  ['motherName', ['اسم الام', 'اسم الأم', 'الام', 'الأم', 'mother name', 'mothername']],
  ['placeOfBirth', ['مكان الولادة', 'محل الولادة', 'place of birth', 'placeofbirth']],
  ['dateOfBirth', ['تاريخ الولادة', 'المواليد', 'تاريخ الميلاد', 'date of birth', 'dateofbirth', 'dob']],
  ['gender', ['الجنس', 'النوع', 'gender', 'sex']],
  ['nationality', ['الجنسية', 'nationality']],
  ['phoneNumber', ['رقم الهاتف', 'الهاتف', 'رقم الجوال', 'الجوال', 'phone', 'phone number', 'phonenumber']],
  ['previousAddress', ['العنوان السابق', 'العنوان', 'السكن', 'مكان السكن', 'previous address', 'previousaddress', 'address']],
  ['recordDate', ['تاريخ تدوين المعلومة', 'تاريخ التدوين', 'record date', 'recorddate']],
  ['notes', ['خانة ملاحظات', 'ملاحظات', 'الملاحظات', 'notes', 'note']],
  ['createdAt', ['تاريخ الإدخال', 'تاريخ الادخال', 'created at', 'createdat']],
];

const HEADER_LOOKUP = new Map<string, FieldKey>();
for (const [field, aliases] of HEADER_ALIASES) {
  for (const alias of aliases) {
    HEADER_LOOKUP.set(normalizeHeader(alias), field);
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseExcelDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y >= 1900 && parsed.y <= 2200) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
    return '';
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}`;
  }

  const str = String(raw).trim();
  if (!str) return '';

  // Already YYYY-MM-DD (optionally with time)
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${pad2(Number(dmyMatch[2]))}-${pad2(Number(dmyMatch[1]))}`;
  }

  // Return trimmed original if it's e.g. just a birth year "1995"
  return str;
}

function normalizeStatus(raw: string): Detainee['status'] {
  const norm = normalizeHeader(raw);
  if (!norm) return 'موقوف';
  if (norm.includes('اخلي') || norm.includes('اخلاء') || norm.includes('released')) {
    return 'أخلي سبيله';
  }
  if (norm.includes('نقل') || norm.includes('سجن') || norm.includes('transfer')) {
    return 'نقل الى سجن';
  }
  return 'موقوف';
}

function normalizeGender(raw: string): string {
  const norm = normalizeHeader(raw);
  if (!norm) return 'ذكر';
  if (norm.includes('انث') || norm === 'female' || norm === 'f') return 'أنثى';
  return 'ذكر';
}

function splitFullName(fullName: string): { firstName: string; fatherName: string; lastName: string } {
  const tokens = fullName.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { firstName: '', fatherName: '', lastName: '' };
  if (tokens.length === 1) return { firstName: tokens[0], fatherName: '', lastName: '' };
  if (tokens.length === 2) return { firstName: tokens[0], fatherName: '', lastName: tokens[1] };
  return {
    firstName: tokens[0],
    fatherName: tokens.slice(1, -1).join(' '),
    lastName: tokens[tokens.length - 1],
  };
}

function toCleanString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '';
  return String(val).trim();
}

/**
 * Parses an Excel (.xlsx, .xls) or CSV file into Detainee records.
 * Preserves existing photos and createdAt timestamps when updating matching records.
 */
export async function importDetaineesFromExcel(
  file: File,
  existingDetainees: Detainee[] = []
): Promise<ExcelImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('ملف Excel فارغ ولا يحتوي على أي ورقة عمل');
  }

  // Prefer the Arabic exported sheet name if present, else fall back to first sheet
  const sheetName = workbook.SheetNames.includes('الموقوفين')
    ? 'الموقوفين'
    : workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) {
    throw new Error('تعذر قراءة ورقة العمل داخل ملف Excel');
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
    raw: true,
  });

  if (rawRows.length === 0) {
    throw new Error('ورقة العمل لا تحتوي على أي صفوف بيانات للاستيراد');
  }

  // Index existing records by ID and normalized full name for photo preservation
  const byId = new Map<string, Detainee>();
  const byName = new Map<string, Detainee>();
  for (const d of existingDetainees) {
    if (d.id) byId.set(d.id.trim(), d);
    const key = `${normalizeNamePart(d.firstName)}|${normalizeNamePart(d.fatherName)}|${normalizeNamePart(d.lastName)}`;
    if (key !== '||') byName.set(key, d);
  }

  const nowIso = new Date().toISOString();
  const records: Detainee[] = [];
  const usedIds = new Set<string>();
  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (let idx = 0; idx < rawRows.length; idx++) {
    const rawRow = rawRows[idx];
    const mapped: Partial<Record<FieldKey, unknown>> = {};

    for (const [colName, cellVal] of Object.entries(rawRow)) {
      const key = HEADER_LOOKUP.get(normalizeHeader(colName));
      if (key && mapped[key] === undefined) {
        mapped[key] = cellVal;
      }
    }

    let firstName = toCleanString(mapped.firstName);
    let fatherName = toCleanString(mapped.fatherName);
    let lastName = toCleanString(mapped.lastName);
    const fullName = toCleanString(mapped.fullName);

    if ((!firstName || !lastName) && fullName) {
      const parts = splitFullName(fullName);
      if (!firstName) firstName = parts.firstName;
      if (!fatherName) fatherName = parts.fatherName;
      if (!lastName) lastName = parts.lastName;
    }

    // Backend requires both firstName and lastName
    if (!firstName || !lastName) {
      skippedCount++;
      continue;
    }

    const rowId = toCleanString(mapped.id);
    const nameKey = `${normalizeNamePart(firstName)}|${normalizeNamePart(fatherName)}|${normalizeNamePart(lastName)}`;
    const existing = (rowId && byId.get(rowId)) || byName.get(nameKey);

    let finalId = rowId || existing?.id || `det-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`;
    if (usedIds.has(finalId)) {
      finalId = `det-${Date.now()}-${idx}-${Math.floor(Math.random() * 10000)}`;
    }
    usedIds.add(finalId);

    if (existing) {
      updatedCount++;
    } else {
      addedCount++;
    }

    const status = normalizeStatus(toCleanString(mapped.status));
    const releaseDate = status === 'أخلي سبيله' ? parseExcelDate(mapped.releaseDate) : '';
    const transferPrison = status === 'نقل الى سجن' ? toCleanString(mapped.transferPrison) : '';
    const transferDate = status === 'نقل الى سجن' ? parseExcelDate(mapped.transferDate) : '';

    const detentionDate = parseExcelDate(mapped.detentionDate) || existing?.detentionDate || '';
    const dateOfBirth = parseExcelDate(mapped.dateOfBirth) || existing?.dateOfBirth || '';
    const recordDate = parseExcelDate(mapped.recordDate) || existing?.recordDate || '';

    const record: Detainee = {
      id: finalId,
      detentionDate,
      detentionCell: toCleanString(mapped.detentionCell) || existing?.detentionCell || '',
      status,
      releaseDate,
      transferPrison,
      transferDate,
      detainedForUnit: toCleanString(mapped.detainedForUnit) || existing?.detainedForUnit || '',
      crimeType: toCleanString(mapped.crimeType) || existing?.crimeType || '',
      firstName,
      fatherName: fatherName || existing?.fatherName || '',
      lastName,
      motherName: toCleanString(mapped.motherName) || existing?.motherName || '',
      placeOfBirth: toCleanString(mapped.placeOfBirth) || existing?.placeOfBirth || '',
      dateOfBirth,
      gender: normalizeGender(toCleanString(mapped.gender) || existing?.gender || ''),
      nationality: toCleanString(mapped.nationality) || existing?.nationality || '',
      phoneNumber: toCleanString(mapped.phoneNumber) || existing?.phoneNumber || '',
      previousAddress: toCleanString(mapped.previousAddress) || existing?.previousAddress || '',
      recordDate,
      // Preserve existing photos on disk since Excel files only contain a photo count column
      photos: existing?.photos ? [...existing.photos] as [string, string, string] : ['', '', ''],
      notes: toCleanString(mapped.notes) || existing?.notes || '',
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    records.push(record);
  }

  return {
    records,
    addedCount,
    updatedCount,
    skippedCount,
    sheetName,
  };
}
