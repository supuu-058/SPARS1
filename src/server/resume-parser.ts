import mammoth from 'mammoth';
import { extractText as extractPdfText } from 'unpdf';

export async function extractTextFromResumeBuffer(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<string> {
  const lower = fileName.toLowerCase();

  try {
    if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) {
      const result = await extractPdfText(new Uint8Array(buffer), {
        mergePages: true,
      });
      const text = Array.isArray(result.text)
        ? result.text.join('\n')
        : String(result.text || '');
      return text.replace(/\u0000/g, '').trim();
    }

    if (
      mimeType ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      lower.endsWith('.docx')
    ) {
      const result = await mammoth.extractRawText({ buffer });
      return (result.value || '').replace(/\u0000/g, '').trim();
    }

    if (mimeType === 'text/plain' || lower.endsWith('.txt')) {
      return buffer.toString('utf8').replace(/\u0000/g, '').trim();
    }

    throw new Error('Unsupported file format. Please upload a PDF or DOCX resume.');
  } catch (error) {
    console.error('Resume text extraction failed:', error);
    if (error instanceof Error && error.message.includes('Unsupported file format')) {
      throw error;
    }
    return '';
  }
}

export function createSimplePdfBuffer(title: string, lines: string[]): Buffer {
  const sanitize = (s: string) =>
    s
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const contentLines: string[] = [
    'BT',
    '/F1 15 Tf',
    '54 748 Td',
    `(${sanitize(title)}) Tj`,
    '/F1 10 Tf',
    '0 -22 Td',
  ];

  for (const line of lines.slice(0, 44)) {
    const trimmed = sanitize(line.slice(0, 92));
    contentLines.push(`(${trimmed}) Tj`);
    contentLines.push('0 -15 Td');
  }
  contentLines.push('ET');

  const streamContent = contentLines.join('\n');
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(streamContent, 'utf8')} >> stream\n${streamContent}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj + '\n';
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}
