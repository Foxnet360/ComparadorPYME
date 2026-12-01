import fs from 'fs';
import JSZip from 'jszip';
import { validateDocxMagicBytes } from '../middleware/upload';

export interface DocxExtractionResult {
  text: string;
  charCount: number;
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(parseInt(code, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function xmlToPlainText(xml: string): string {
  const withBreaks = xml
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<[^>]+>/g, '');

  return decodeXmlEntities(withBreaks)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts readable plain text from a `.docx` Word document (headers, body, footers).
 */
export async function extractTextFromDocx(filePath: string): Promise<DocxExtractionResult> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`DOCX file not found: ${filePath}`);
  }
  if (!validateDocxMagicBytes(filePath)) {
    throw new Error(`Invalid DOCX archive signature: ${filePath}`);
  }

  const buffer = await fs.promises.readFile(filePath);
  const zip = await JSZip.loadAsync(buffer);

  const partNames = Object.keys(zip.files)
    .filter(
      (name) =>
        name === 'word/document.xml' ||
        /^word\/header\d*\.xml$/i.test(name) ||
        /^word\/footer\d*\.xml$/i.test(name)
    )
    .sort((a, b) => {
      const rank = (n: string) => (n.includes('header') ? 0 : n === 'word/document.xml' ? 1 : 2);
      const rDiff = rank(a) - rank(b);
      return rDiff !== 0 ? rDiff : a.localeCompare(b);
    });

  const sections: string[] = [];
  for (const partName of partNames) {
    const file = zip.files[partName];
    if (!file) continue;
    const xml = await file.async('string');
    const plain = xmlToPlainText(xml);
    if (plain) sections.push(plain);
  }

  const text = sections.join('\n\n');
  return {
    text,
    charCount: text.length,
  };
}
