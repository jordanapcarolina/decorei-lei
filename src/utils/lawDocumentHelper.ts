import { detectArticleAndSubtheme } from './questionAiDetector';

export interface AnalyzedLawDocument {
  subject: string;
  subtheme: string;
  articles: string[];
  pdfBaseName: string;
}

export function analyzeLawDocument(
  fileName: string,
  textContent: string,
  availableSubjects: string[] = []
): AnalyzedLawDocument {
  const combinedText = `${fileName}\n${textContent}`.trim();
  const lower = combinedText.toLowerCase();

  let matchedSubject = '';
  for (const subj of availableSubjects) {
    const cleanSubj = String(subj ?? '').trim();
    if (cleanSubj && lower.includes(cleanSubj.toLowerCase())) {
      matchedSubject = cleanSubj;
      break;
    }
  }

  if (!matchedSubject) {
    if (lower.includes('constitui') || lower.includes('cf/88') || lower.includes('direitos fundamentais')) {
      matchedSubject = 'Direito Constitucional';
    } else if (lower.includes('penal') || lower.includes('crime') || lower.includes('código penal')) {
      matchedSubject = 'Direito Penal';
    } else if (lower.includes('processo civil') || lower.includes('cpc')) {
      matchedSubject = 'Direito Processual Civil';
    } else if (lower.includes('processo penal') || lower.includes('cpp')) {
      matchedSubject = 'Direito Processual Penal';
    } else {
      matchedSubject = availableSubjects[0] || 'Legislação Geral';
    }
  }

  const meta = detectArticleAndSubtheme(combinedText, matchedSubject);
  const articleMatches = Array.from(
    combinedText.matchAll(/\b(?:art\.?|artigo)\s*\d+[º°a-zA-Z]*/gi)
  ).map((m) => m[0].replace(/\s+/g, ' ').trim().replace(/^(?:artigo|art\.?)\b/i, 'Art.'));

  const uniqueArticles = Array.from(
    new Set([meta.article, ...articleMatches].filter(Boolean))
  );

  const pdfBaseName = fileName.replace(/\.[^/.]+$/, '') || 'documento';

  return {
    subject: matchedSubject,
    subtheme: meta.subtheme || 'Geral',
    articles: uniqueArticles.length > 0 ? uniqueArticles : ['Art. 1º'],
    pdfBaseName,
  };
}

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7EÀ-ÿ]/g, ' ')
    .replace(/\\/g, '\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Gera um PDF simples e válido no navegador a partir de um texto/documento qualquer.
 */
export function buildPdfBlobFromText(title: string, bodyText: string): Blob {
  const rawLines = `${title}\n\n${bodyText || 'Documento convertido para PDF.'}`
    .split(/\r?\n/)
    .flatMap((line) => {
      const clean = line.trim();
      if (!clean) return [''];
      const chunks: string[] = [];
      for (let i = 0; i < clean.length; i += 85) {
        chunks.push(clean.slice(i, i + 85));
      }
      return chunks;
    })
    .slice(0, 45);

  const streamLines = [
    'BT',
    '/F1 11 Tf',
    '50 750 Td',
    '14 TL',
    ...rawLines.map((l, idx) =>
      idx === 0 ? `(${escapePdfText(l)}) Tj` : `T* (${escapePdfText(l)}) Tj`
    ),
    'ET',
  ];
  const streamContent = streamLines.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
