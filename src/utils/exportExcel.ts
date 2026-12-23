import ExcelJS from 'exceljs';
import { Detainee } from '../types';

interface ColumnSpec {
  header: string;
  key: string;
  width: number;
  align: 'center' | 'right';
}

const COLUMNS: ColumnSpec[] = [
  { header: 'ت', key: 'seq', width: 6, align: 'center' },
  // الاسم والمعلومات الشخصية
  { header: 'الاسم الكامل', key: 'fullName', width: 28, align: 'right' },
  { header: 'اسم الام', key: 'motherName', width: 20, align: 'right' },
  { header: 'مكان الولادة', key: 'placeOfBirth', width: 16, align: 'right' },
  { header: 'تاريخ الولادة', key: 'dateOfBirth', width: 15, align: 'center' },
  { header: 'الجنس', key: 'gender', width: 10, align: 'center' },
  { header: 'الجنسية', key: 'nationality', width: 14, align: 'center' },
  { header: 'رقم الهاتف', key: 'phoneNumber', width: 16, align: 'center' },
  { header: 'العنوان السابق', key: 'previousAddress', width: 30, align: 'right' },
  // حالة الموقوف وبيانات التوقيف
  { header: 'حالة الموقوف', key: 'status', width: 15, align: 'center' },
  { header: 'تاريخ إخلاء السبيل', key: 'releaseDate', width: 18, align: 'center' },
  { header: 'السجن المنقول إليه', key: 'transferPrison', width: 20, align: 'right' },
  { header: 'تاريخ النقل للسجن', key: 'transferDate', width: 18, align: 'center' },
  { header: 'تاريخ التوقيف', key: 'detentionDate', width: 15, align: 'center' },
  { header: 'نظارة التوقيف', key: 'detentionCell', width: 24, align: 'right' },
  { header: 'موقوف لصالح', key: 'detainedForUnit', width: 22, align: 'right' },
  { header: 'نوع الجرم', key: 'crimeType', width: 24, align: 'right' },
  { header: 'تاريخ تدوين المعلومة', key: 'recordDate', width: 19, align: 'center' },
  { header: 'عدد الصور المرفقة', key: 'photoCount', width: 16, align: 'center' },
  { header: 'خانة ملاحظات', key: 'notes', width: 38, align: 'right' },
  { header: 'معرف السجل', key: 'id', width: 20, align: 'center' },
  { header: 'تاريخ الإدخال', key: 'createdAt', width: 22, align: 'center' },
];

/**
 * Builds an RTL, styled Excel (.xlsx) workbook buffer with colored headers matching the app theme.
 */
export async function buildDetaineesExcelBuffer(detainees: Detainee[]): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'قوى الأمن الداخلي - مركز القيادة والتحكم';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('الموقوفين', {
    views: [
      {
        rightToLeft: true,
        state: 'frozen',
        ySplit: 1,
      },
    ],
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  worksheet.columns = COLUMNS.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width,
  }));

  // Style Header Row (matches app petrol-teal #145563 header with warm-gold #C9A86A bottom accent)
  const headerRow = worksheet.getRow(1);
  headerRow.height = 30;
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF145563' },
    };
    cell.font = {
      name: 'Arial',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
      readingOrder: 'rtl',
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0F3F4A' } },
      left: { style: 'thin', color: { argb: 'FF237080' } },
      right: { style: 'thin', color: { argb: 'FF237080' } },
      bottom: { style: 'medium', color: { argb: 'FFC9A86A' } },
    };
  });

  // Add and style data rows
  detainees.forEach((d, index) => {
    const photoCount = d.photos ? d.photos.filter((p) => p && p.trim().length > 0).length : 0;
    const status = d.status || 'موقوف';

    const row = worksheet.addRow({
      seq: index + 1,
      status,
      releaseDate: status === 'أخلي سبيله' ? (d.releaseDate || '') : '',
      transferPrison: status === 'نقل الى سجن' ? (d.transferPrison || '') : '',
      transferDate: status === 'نقل الى سجن' ? (d.transferDate || '') : '',
      detainedForUnit: d.detainedForUnit || '',
      crimeType: d.crimeType || '',
      detentionDate: d.detentionDate || '',
      detentionCell: d.detentionCell || '',
      fullName: [d.firstName, d.fatherName, d.lastName].map((s) => (s || '').trim()).filter(Boolean).join(' '),
      motherName: d.motherName || '',
      placeOfBirth: d.placeOfBirth || '',
      dateOfBirth: d.dateOfBirth || '',
      gender: d.gender || '',
      nationality: d.nationality || '',
      phoneNumber: d.phoneNumber || '',
      previousAddress: d.previousAddress || '',
      recordDate: d.recordDate || '',
      photoCount: `${photoCount} من 3`,
      notes: d.notes || '',
      id: d.id,
      createdAt: d.createdAt ? new Date(d.createdAt).toLocaleString('ar-EG') : '',
    });

    row.height = 22;
    const isAlt = index % 2 === 1;
    const baseFillArgb = isAlt ? 'FFF2F7F8' : 'FFFFFFFF';

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const colSpec = COLUMNS[colNumber - 1];
      cell.font = {
        name: 'Arial',
        size: 10,
        color: { argb: 'FF0F172A' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: baseFillArgb },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colSpec?.align || 'right',
        wrapText: true,
        readingOrder: 'rtl',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };

      // Highlight detainee status cell with matching badge colors
      if (colSpec?.key === 'status') {
        if (status === 'أخلي سبيله') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
          cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF065F46' } };
        } else if (status === 'نقل الى سجن') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
          cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF1E40AF' } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
          cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF9F1239' } };
        }
      }
    });
  });

  // Enable Excel AutoFilter across all header columns
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: COLUMNS.length },
  };

  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
}

/**
 * Exports a list of detainees to a styled, Right-to-Left Excel (.xlsx) file.
 */
export async function exportDetaineesToExcel(
  detainees: Detainee[],
  filenamePrefix = 'سجل_الموقوفين'
): Promise<void> {
  if (!detainees || detainees.length === 0) {
    return;
  }

  const buffer = await buildDetaineesExcelBuffer(detainees);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filenamePrefix}_${dateStr}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
