import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AdminSettings } from '../types';
import { buildXlsxBlob } from './xlsxBuilder';
import type { XlsxCell } from './xlsxBuilder';

export interface ExportDocumentOptions {
  title: string;
  subtitle?: string;
  reference?: string;
  metaLines?: { label: string; value: string }[];
  columns: string[];
  rows: (string | number)[][];
  filenameBase: string;
  settings: AdminSettings;
  includeSignatures?: boolean;
  beneficiaryLabel?: string;
}

export function formatFrenchDate(dateStr: string): string {
  if (!dateStr) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('fr-FR');
}

export function formatFrenchDateTime(isoStr: string): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function exportToExcel(options: ExportDocumentOptions): void {
  const headerBanner: XlsxCell[][] = [
    [{ value: options.settings.administrationName, style: 'bold' }],
    [{ value: options.settings.managingServiceName }],
    [{ value: options.title, style: 'bold' }],
    [{ value: `Date d'édition : ${new Date().toLocaleDateString('fr-FR')}` }],
    [],
  ];

  const metaRows: XlsxCell[][] = (options.metaLines || []).map((m) => [
    { value: m.label, style: 'bold' },
    { value: m.value },
  ]);

  const tableHeader: XlsxCell[] = options.columns.map((col) => ({
    value: col,
    style: 'header',
  }));

  const tableBody: XlsxCell[][] = options.rows.map((row) =>
    row.map((cell) => ({ value: cell })),
  );

  const sheetData: XlsxCell[][] = [
    ...headerBanner,
    ...(metaRows.length > 0 ? [...metaRows, []] : []),
    tableHeader,
    ...tableBody,
  ];

  const blob = buildXlsxBlob(sheetData, 'Registre');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${options.filenameBase}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function exportToPdf(options: ExportDocumentOptions): void {
  const doc = new jsPDF({
    orientation: options.columns.length > 6 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Top Administrative Header Band
  doc.setFillColor(23, 54, 93); // #17365D
  doc.rect(margin, 12, pageWidth - margin * 2, 18, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(options.settings.administrationName.toUpperCase(), margin + 4, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(options.settings.managingServiceName, margin + 4, 25);

  if (options.settings.phone || options.settings.email) {
    const contactText = [options.settings.phone, options.settings.email].filter(Boolean).join(' · ');
    doc.text(contactText, pageWidth - margin - 4, 25, { align: 'right' });
  }

  // Document Title & Reference
  let cursorY = 38;
  doc.setTextColor(23, 54, 93);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(options.title, margin, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  const dateText = `Édité le ${new Date().toLocaleDateString('fr-FR')}`;
  doc.text(options.reference ? `${options.reference} · ${dateText}` : dateText, pageWidth - margin, cursorY, {
    align: 'right',
  });

  cursorY += 5;
  if (options.subtitle) {
    doc.setFontSize(9.5);
    doc.text(options.subtitle, margin, cursorY);
    cursorY += 5;
  }

  // Metadata lines
  if (options.metaLines && options.metaLines.length > 0) {
    cursorY += 2;
    doc.setDrawColor(214, 226, 238);
    doc.setFillColor(246, 250, 253);
    const boxHeight = Math.ceil(options.metaLines.length / 2) * 7 + 4;
    doc.rect(margin, cursorY, pageWidth - margin * 2, boxHeight, 'FD');

    doc.setFontSize(9);
    options.metaLines.forEach((m, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = margin + 4 + col * ((pageWidth - margin * 2) / 2);
      const y = cursorY + 6 + row * 7;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(23, 54, 93);
      doc.text(`${m.label} : `, x, y);
      const labelWidth = doc.getTextWidth(`${m.label} : `);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(String(m.value), x + labelWidth, y);
    });
    cursorY += boxHeight + 6;
  } else {
    cursorY += 4;
  }

  // Data Table
  autoTable(doc, {
    startY: cursorY,
    head: [options.columns],
    body: options.rows.map((r) => r.map((c) => String(c))),
    margin: { left: margin, right: margin },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.8,
      textColor: [15, 35, 60],
      lineColor: [214, 226, 238],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [23, 54, 93],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [244, 248, 252],
    },
  });

  // Signature & Stamp Block
  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 30;
  const pageHeight = doc.internal.pageSize.getHeight();

  if (options.includeSignatures !== false) {
    let sigY = finalY + 12;
    if (sigY + 36 > pageHeight - 14) {
      doc.addPage();
      sigY = 20;
    }

    const colWidth = (pageWidth - margin * 2 - 12) / 3;
    const boxes = [
      { title: 'Signature du responsable du stock', sub: 'Nom, date et visa' },
      { title: options.beneficiaryLabel || 'Signature du bénéficiaire', sub: 'Pour réception conforme' },
      { title: "Cachet de l'administration", sub: 'Sceau officiel' },
    ];

    boxes.forEach((box, idx) => {
      const bx = margin + idx * (colWidth + 6);
      doc.setDrawColor(180, 198, 216);
      doc.rect(bx, sigY, colWidth, 28);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(23, 54, 93);
      doc.text(box.title, bx + colWidth / 2, sigY + 5.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(box.sub, bx + colWidth / 2, sigY + 10, { align: 'center' });
    });
  }

  doc.save(`${options.filenameBase}.pdf`);
}
