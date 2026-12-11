import { checkImageFile, preparePhoto } from '@housekeeping/api';
import { IMAGE_EDIT_MAX_SIDE } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';

import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

/**
 * A photo of a device, shrunk on the device before anything is sent (spec 0134, REQ-005): the
 * Ausgangsfoto with 1600 px, the template for the AI with 1024 px, and a preview address.
 */
export interface EquipmentPhoto {
  source: Blob;
  template: Blob;
  uri: string;
}

export async function prepareEquipmentPhoto(file: Blob): Promise<EquipmentPhoto> {
  const checked = checkImageFile(file);
  const source = await preparePhoto(checked);
  const template = await preparePhoto(checked, IMAGE_EDIT_MAX_SIDE);
  return { source, template, uri: URL.createObjectURL(template) };
}

/**
 * A picture job that goes on after its window closed: the tile shows „Bild entsteht …“ meanwhile;
 * a failure comes as a toast (AC-013 names „Neu erzeugen“).
 */
export function inBackground(work: () => Promise<unknown>): void {
  void work().catch((caught: unknown) => {
    toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
  });
}
