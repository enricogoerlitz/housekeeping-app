import { preparePhoto } from '@housekeeping/api';
import {
  AGENT_ATTACHMENT_REJECTED,
  AGENT_LIMITS,
  attachmentKind,
  type AgentAttachment,
} from '@housekeeping/core';

// Spec 0067, REQ-005, decision 9: what "+" attaches to a message. Photos become JPEGs like every
// photo of the app (preparePhoto, 1280 px; HEIC from the iPhone too), PDF files go as they are up
// to about 4 MB; anything else is refused before it is sent (AC-010).

export interface PickedAttachment {
  key: string;
  attachment: AgentAttachment;
  /** "Foto" or the file's name, for the chip. */
  label: string;
  /**
   * Preview feedback 28.11.: the local copy (an object URL) for the preview in the composer and
   * with the sent message; never uploaded anywhere but in the message itself.
   */
  previewUri: string;
}

/** What the person's message shows of its files (local copies, gone with the page). */
export interface AttachmentPreview {
  kind: 'image' | 'pdf';
  uri: string;
  name: string;
}

export const previewOf = (picked: PickedAttachment): AttachmentPreview => ({
  kind: picked.attachment.kind,
  uri: picked.previewUri,
  name: picked.label,
});

/**
 * Spec 0075, decision 1, measured through the agent with ten cookbook pages (03.12.2026): a small
 * "1,3" was read right in 29 of 35 answers at 1280 px and 36 of 36 at 1600 px, where a page takes
 * up to 515,000 characters. Ten photos share the limit of a message, so a heavier one is drawn
 * smaller.
 */
const PHOTO_CHARS = 750_000;
/** A photographed book page exported as PNG has up to 26 MB; only its small copy is sent. */
const PHOTO_INPUT_BYTES = 40 * 1024 * 1024;
const PHOTO_STEPS = [
  [1600, 0.82],
  [1280, 0.82],
  [1280, 0.6],
  [1024, 0.6],
] as const;
const ATTACHMENT_TOO_LARGE = 'Die Datei ist zu groß – höchstens 4 MB';
export const ATTACHMENTS_TOO_LARGE = 'Zusammen zu groß – schick sie in zwei Nachrichten';
const ATTACHMENT_UNREADABLE = 'Die Datei ließ sich nicht lesen – bitte noch einmal.';

const PDF_START = '%PDF-';

/** What "+" offers in the browser's picker. */
export const ATTACHMENT_ACCEPT = 'image/*,application/pdf,.pdf';

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      if (comma < 0) reject(new Error(ATTACHMENT_UNREADABLE));
      else resolve(result.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error(ATTACHMENT_UNREADABLE));
    reader.readAsDataURL(blob);
  });
}

let serial = 0;

/** A picked file as an attachment; throws an Error with the person's message otherwise. */
export async function prepareAttachment(file: File): Promise<PickedAttachment> {
  const kind = attachmentKind({ type: file.type, name: file.name });
  if (!kind) throw new Error(AGENT_ATTACHMENT_REJECTED);
  // Taken before the first await: files prepared at once each keep their own (spec 0075, AC-008).
  serial += 1;
  const key = `a${serial}`;
  if (kind === 'image') {
    let jpeg!: Blob;
    let dataUrl = '';
    for (const [side, quality] of PHOTO_STEPS) {
      jpeg = await preparePhoto(file, side, quality, PHOTO_INPUT_BYTES);
      dataUrl = `data:image/jpeg;base64,${await base64Of(jpeg)}`;
      if (dataUrl.length <= PHOTO_CHARS) break;
    }
    if (dataUrl.length > AGENT_LIMITS.imageChars) throw new Error(ATTACHMENT_TOO_LARGE);
    return {
      key,
      label: 'Foto',
      attachment: { kind: 'image', dataUrl },
      previewUri: URL.createObjectURL(jpeg),
    };
  }
  // Its name and type are only claims: an HTML file called "x.pdf" would open as a page of the app.
  if ((await file.slice(0, PDF_START.length).text()) !== PDF_START) {
    throw new Error(AGENT_ATTACHMENT_REJECTED);
  }
  const dataUrl = `data:application/pdf;base64,${await base64Of(file)}`;
  if (dataUrl.length > AGENT_LIMITS.pdfChars) throw new Error(ATTACHMENT_TOO_LARGE);
  const name = file.name.trim().slice(0, 120) || 'Datei.pdf';
  return {
    key,
    label: name,
    attachment: { kind: 'pdf', name, dataUrl },
    previewUri: URL.createObjectURL(new Blob([file], { type: 'application/pdf' })),
  };
}
