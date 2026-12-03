import * as pdfjsLib from 'pdfjs-dist/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';

// Configure PDF.js worker for Vite bundling
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_CV_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

const ALLOWED_MIME_TYPES = new Set([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export function validateCvFile(file) {
    if (!file) {
        return 'Please select a CV file.';
    }

    const nameLower = (file.name || '').toLowerCase();
    const isPdf = nameLower.endsWith('.pdf') || file.type === 'application/pdf';
    const isDocx =
        nameLower.endsWith('.docx') ||
        file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    if (!isPdf && !isDocx && !ALLOWED_MIME_TYPES.has(file.type)) {
        return 'Unsupported file type. Please upload a PDF (.pdf) or Word (.docx) file.';
    }

    if (file.size > MAX_CV_SIZE_BYTES) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        return `File is too large (${sizeMb} MB). Maximum allowed size is 50 MB.`;
    }

    if (file.size === 0) {
        return 'The selected file is empty.';
    }

    return null;
}

export async function extractCvText(file) {
    const validationError = validateCvFile(file);
    if (validationError) {
        throw new Error(validationError);
    }

    const nameLower = (file.name || '').toLowerCase();
    const isPdf = nameLower.endsWith('.pdf') || file.type === 'application/pdf';
    const arrayBuffer = await file.arrayBuffer();

    let extractedText = '';

    if (isPdf) {
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
        const pdf = await loadingTask.promise;
        const pageTexts = [];

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const content = await page.getTextContent();
            const strings = content.items
                .map((item) => ('str' in item ? item.str : ''))
                .filter(Boolean);
            pageTexts.push(strings.join(' '));
        }

        extractedText = pageTexts.join('\n').trim();
    } else {
        const result = await mammoth.extractRawText({ arrayBuffer });
        extractedText = (result?.value || '').trim();
    }

    if (!extractedText || extractedText.length < 20) {
        throw new Error(
            'No selectable text found in this file (it may be a scanned image). Please continue with manual entry.',
        );
    }

    // Cap text sent to the parser to keep token usage & cost predictable
    return extractedText.slice(0, 15000);
}
