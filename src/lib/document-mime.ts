import path from "path";

export const DOCUMENT_MIME_BY_EXT: Record<string, string> = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".odt": "application/vnd.oasis.opendocument.text",
    ".ods": "application/vnd.oasis.opendocument.spreadsheet",
    ".odp": "application/vnd.oasis.opendocument.presentation",
    ".rtf": "application/rtf",
    ".txt": "text/plain; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".xml": "application/xml",
    ".json": "application/json",
    ".ofx": "application/x-ofx",
    ".zip": "application/zip",
    ".rar": "application/vnd.rar",
    ".7z": "application/x-7z-compressed",
    ".tar": "application/x-tar",
    ".gz": "application/gzip",
    ".dwg": "application/acad",
    ".dxf": "application/dxf",
    ".psd": "image/vnd.adobe.photoshop",
    ".ai": "application/postscript",
    ".eps": "application/postscript",
    ".cdr": "application/cdr",
};

export const SAFE_DOCUMENT_EXTENSIONS = new Set<string>(Object.keys(DOCUMENT_MIME_BY_EXT));

/**
 * Resolve a reliable MIME type for WhatsApp document delivery.
 * Windows/Chrome frequently submits an empty string ("") for .rar, .7z, .xml, .ofx, .dwg or Office files.
 */
export function resolveDocumentMimeType(fileName?: string | null, rawMime?: string | null): string {
    const cleanMime = (rawMime || "").trim();
    if (cleanMime && cleanMime !== "application/octet-stream") {
        return cleanMime;
    }
    const ext = fileName ? path.extname(fileName).toLowerCase() : "";
    if (ext && DOCUMENT_MIME_BY_EXT[ext]) {
        return DOCUMENT_MIME_BY_EXT[ext].split(";")[0];
    }
    return cleanMime || "application/octet-stream";
}
