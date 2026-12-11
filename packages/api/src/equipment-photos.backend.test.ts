// Spec 0134: recognising a device by photo (ai-equipment), its Gerätebild made by ai-image from
// the own photo (the Ausgangsfoto), "Neu erzeugen" and "Bild entfernen" — against the in-memory
// server: files in household-media, both paths through set_equipment_photos, the replaced files
// deleted afterwards.
import { describe, expect, it } from 'vitest';

import { AiError } from './ai';
import { bytesToBase64 } from './ai-recipes';
import { H, withBackend } from './backend-test-helpers';
import { createEquipmentConfirmed } from './commands-sport-catalog';
import {
  adoptEquipmentPhoto,
  EQUIPMENT_AI_UNAVAILABLE_MESSAGE,
  EQUIPMENT_CHANGED_MESSAGE,
  EQUIPMENT_IMAGE_FAILED_MESSAGE,
  EquipmentImageError,
  isEquipmentImagePending,
  recognizeEquipmentAsync,
  regenerateEquipmentImage,
  removeEquipmentImage,
  setEquipmentPhoto,
} from './equipment-photos';
import { thumbPath } from './photos-remote';
import { ENRICO, NADJA } from './seed/demo';
import { getData, OfflineError } from './store';
import { TransportError } from './transport';

const fx = withBackend();
const DEVICE = 'q-legpress';
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const jpeg = (fill = 1) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), new Uint8Array(512).fill(fill)], {
    type: 'image/jpeg',
  });
const PATH = new RegExp(`^${H}/equipment/${DEVICE}/[0-9a-f-]{36}\\.jpg$`);
const device = () => getData().equipment.find((entry) => entry.id === DEVICE);

function seedDevice(extra: Record<string, unknown> = {}) {
  fx.server.insertRows(H, {
    equipment: [
      {
        id: DEVICE,
        name: 'Beinpresse 45°',
        name_key: 'beinpresse 45',
        aliases: [],
        kind: 'machine_legs',
        body_parts: ['legs'],
        ...extra,
      },
    ],
  });
}

/** ai-image answering with one picture and recording what it was asked. */
function imageAi(sent: unknown[] = []) {
  fx.server.setAi({
    image: (request) => {
      sent.push(request);
      return { images: [bytesToBase64(JPEG)], failed: 0 };
    },
  });
  return sent;
}

async function settled<T>(promise: Promise<T>): Promise<T | unknown> {
  const caught = promise.then(
    (value) => value,
    (error: unknown) => error,
  );
  await fx.settle();
  return caught;
}

describe('Gerät per Foto erkennen (spec 0134, REQ-001)', () => {
  it('AC-001: the photo goes as a JPEG data URL with the household; the reply comes back', async () => {
    seedDevice();
    await fx.startEnrico();
    const sent: unknown[] = [];
    const reply = {
      recognized: true,
      matches: [{ equipmentId: DEVICE, likelihood: 'high' as const }],
      exerciseIds: [],
      suggestion: null,
    };
    fx.server.setAi({
      equipment: (request) => {
        sent.push(request);
        return reply;
      },
    });
    await expect(
      recognizeEquipmentAsync(new Blob([JPEG], { type: 'image/jpeg' })),
    ).resolves.toEqual(reply);
    expect(sent).toEqual([{ householdId: H, photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }]);
  });

  it('AC-005: an AI that is down becomes an AiError with the German message', async () => {
    await fx.startEnrico();
    const error = await recognizeEquipmentAsync(jpeg()).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AiError);
    expect((error as Error).message).toBe(EQUIPMENT_AI_UNAVAILABLE_MESSAGE);
    expect(EQUIPMENT_AI_UNAVAILABLE_MESSAGE).toBe(
      'Die KI ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.',
    );
  });

  it('AC-004: offline nothing is sent', async () => {
    await fx.startEnrico();
    fx.environment.setOnline(false);
    await expect(recognizeEquipmentAsync(jpeg())).rejects.toBeInstanceOf(OfflineError);
    expect(fx.calls).toEqual([]);
  });

  it('AC-023: a member of another household is refused by the server', async () => {
    seedDevice();
    await fx.startEnrico();
    fx.server.setAi({
      equipment: () => ({ recognized: false, matches: [], exerciseIds: [], suggestion: null }),
    });
    const wire = fx.server.transport(ENRICO);
    await expect(
      wire.aiEquipment({ householdId: crypto.randomUUID(), photo: 'data:image/jpeg;base64,/9j/' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('Gerätebild aus dem eigenen Foto (spec 0134, REQ-003)', () => {
  it('AC-009: Ausgangsfoto and Gerätebild land in the device folder, set together; Nadja sees them', async () => {
    seedDevice();
    await fx.startEnrico();
    const sent = imageAi();
    const done = settled(
      adoptEquipmentPhoto(DEVICE, jpeg(1), new Blob([JPEG], { type: 'image/jpeg' })),
    );
    expect(isEquipmentImagePending(DEVICE)).toBe(true);
    expect(await done).toBe('created');
    expect(isEquipmentImagePending(DEVICE)).toBe(false);
    expect(device()?.imagePath).toMatch(PATH);
    expect(device()?.sourcePhotoPath).toMatch(PATH);
    expect(device()?.imagePath).not.toBe(device()?.sourcePhotoPath);
    expect(sent).toEqual([
      {
        householdId: H,
        prompt: 'Beinpresse 45°',
        styles: [],
        image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        context: { kind: 'equipment', title: 'Beinpresse 45°' },
        count: 1,
      },
    ]);
    expect(fx.server.media(device()?.imagePath ?? '')).toBeDefined();
    expect(fx.server.media(device()?.sourcePhotoPath ?? '')).toBeDefined();
    const nadja = await fx.startNadja();
    expect(fx.nadjaData(nadja).equipment.find((entry) => entry.id === DEVICE)).toMatchObject({
      imagePath: device()?.imagePath,
      sourcePhotoPath: device()?.sourcePhotoPath,
    });
  });

  it('AC-006: a new device from the suggestion is on the server before its pictures are set', async () => {
    await fx.startEnrico();
    imageAi();
    const created = settled(
      createEquipmentConfirmed({
        name: 'Vibrationsplatte',
        kind: undefined,
        bodyParts: ['full_body'],
        aliases: [],
      }),
    );
    const id = (await created) as string;
    expect(await settled(adoptEquipmentPhoto(id, jpeg(1), jpeg(2)))).toBe('created');
    const made = getData().equipment.find((entry) => entry.id === id);
    expect(made?.imagePath).toMatch(new RegExp(`^${H}/equipment/${id}/`));
    expect(made?.bodyParts).toEqual(['full_body']);
  });

  it('AC-010: a device that has an image keeps it and nothing is uploaded', async () => {
    seedDevice();
    await fx.startEnrico();
    imageAi();
    await settled(adoptEquipmentPhoto(DEVICE, jpeg(1), jpeg(2)));
    const before = device();
    fx.clearCalls();
    expect(await settled(adoptEquipmentPhoto(DEVICE, jpeg(3), jpeg(4)))).toBe('kept');
    expect(fx.calls).toEqual([]);
    expect(device()).toEqual(before);
  });

  it('AC-013: when the image AI fails the Ausgangsfoto stays and the hint is thrown', async () => {
    seedDevice();
    await fx.startEnrico();
    const error = await settled(adoptEquipmentPhoto(DEVICE, jpeg(1), jpeg(2)));
    expect(error).toBeInstanceOf(EquipmentImageError);
    expect((error as Error).message).toBe(EQUIPMENT_IMAGE_FAILED_MESSAGE);
    expect(device()?.imagePath).toBeUndefined();
    expect(device()?.sourcePhotoPath).toMatch(PATH);
    expect(isEquipmentImagePending(DEVICE)).toBe(false);
  });

  it('AC-011: "Neu erzeugen" makes a new image from the Ausgangsfoto and deletes the old file', async () => {
    seedDevice();
    await fx.startEnrico();
    imageAi();
    await settled(adoptEquipmentPhoto(DEVICE, jpeg(1), jpeg(2)));
    const old = device();
    const sent = imageAi();
    await settled(regenerateEquipmentImage(DEVICE));
    expect(device()?.sourcePhotoPath).toBe(old?.sourcePhotoPath);
    expect(device()?.imagePath).toMatch(PATH);
    expect(device()?.imagePath).not.toBe(old?.imagePath);
    expect(fx.server.media(old?.imagePath ?? '')).toBeUndefined();
    expect(fx.server.media(old?.sourcePhotoPath ?? '')).toBeDefined();
    expect(sent).toEqual([
      expect.objectContaining({
        context: { kind: 'equipment', title: 'Beinpresse 45°' },
        count: 1,
      }),
    ]);
  });

  it('"Neu erzeugen" while another member took a new photo keeps hers and drops its own image', async () => {
    seedDevice();
    await fx.startEnrico();
    imageAi();
    await settled(adoptEquipmentPhoto(DEVICE, jpeg(1), jpeg(2)));
    const nadja = fx.server.transport(NADJA);
    const theirs = {
      image: `${H}/equipment/${DEVICE}/${crypto.randomUUID()}.jpg`,
      source: `${H}/equipment/${DEVICE}/${crypto.randomUUID()}.jpg`,
    };
    fx.server.setAi({
      image: () => {
        // Nadja's device stores her photo while Enrico's image is being made.
        void nadja.uploadMedia(theirs.image, jpeg(7));
        void nadja.uploadMedia(theirs.source, jpeg(8));
        void nadja.setEquipmentPhotos(H, DEVICE, theirs.image, theirs.source);
        return { images: [bytesToBase64(JPEG)], failed: 0 };
      },
    });
    const error = await settled(regenerateEquipmentImage(DEVICE));
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(EQUIPMENT_CHANGED_MESSAGE);
    expect(device()?.imagePath).toBe(theirs.image);
    expect(device()?.sourcePhotoPath).toBe(theirs.source);
    expect(fx.server.media(theirs.image)).toBeDefined();
    expect(fx.server.media(theirs.source)).toBeDefined();
    const own = fx.calls
      .filter((call) => call.fn === 'uploadMedia')
      .map((call) => String(call.args[0]))
      .filter((path) => !path.endsWith('.thumb.jpg'))
      .at(-1);
    expect(own && fx.server.media(own)).toBeUndefined();
  });

  it('"Neues Foto" replaces both and deletes both old files', async () => {
    seedDevice();
    await fx.startEnrico();
    imageAi();
    await settled(adoptEquipmentPhoto(DEVICE, jpeg(1), jpeg(2)));
    const old = device();
    await settled(setEquipmentPhoto(DEVICE, jpeg(5), jpeg(6)));
    expect(device()?.imagePath).not.toBe(old?.imagePath);
    expect(device()?.sourcePhotoPath).not.toBe(old?.sourcePhotoPath);
    expect(fx.server.media(old?.imagePath ?? '')).toBeUndefined();
    expect(fx.server.media(old?.sourcePhotoPath ?? '')).toBeUndefined();
    expect(fx.server.media(thumbPath(old?.imagePath ?? ''))).toBeUndefined();
  });

  it('AC-012: "Bild entfernen" clears both paths, then deletes both files', async () => {
    seedDevice();
    await fx.startEnrico();
    imageAi();
    await settled(adoptEquipmentPhoto(DEVICE, jpeg(1), jpeg(2)));
    const old = device();
    await settled(removeEquipmentImage(DEVICE));
    expect(device()?.imagePath).toBeUndefined();
    expect(device()?.sourcePhotoPath).toBeUndefined();
    expect(fx.server.media(old?.imagePath ?? '')).toBeUndefined();
    expect(fx.server.media(old?.sourcePhotoPath ?? '')).toBeUndefined();
  });

  it('a refused set_equipment_photos deletes both uploads again', async () => {
    seedDevice();
    await fx.startEnrico();
    imageAi();
    fx.server.failNext('set_equipment_photos', new TransportError('permanent', '23514', 400));
    const error = await settled(adoptEquipmentPhoto(DEVICE, jpeg(1), jpeg(2)));
    expect(error).toBeInstanceOf(Error);
    const uploaded = fx.calls
      .filter((call) => call.fn === 'uploadMedia')
      .map((call) => String(call.args[0]))
      .filter((path) => !path.endsWith('.thumb.jpg'));
    expect(uploaded).toHaveLength(2);
    for (const path of uploaded) expect(fx.server.media(path)).toBeUndefined();
    expect(device()?.imagePath).toBeUndefined();
  });

  it('offline: nothing is uploaded or generated', async () => {
    seedDevice();
    await fx.startEnrico();
    fx.environment.setOnline(false);
    await expect(adoptEquipmentPhoto(DEVICE, jpeg(), jpeg())).rejects.toBeInstanceOf(OfflineError);
    await expect(regenerateEquipmentImage(DEVICE)).rejects.toBeInstanceOf(OfflineError);
    await expect(removeEquipmentImage(DEVICE)).rejects.toBeInstanceOf(OfflineError);
    expect(fx.calls).toEqual([]);
  });

  it('AC-021: the server refuses a member of another household and paths of another device', async () => {
    seedDevice();
    await fx.startEnrico();
    const own = fx.server.transport(ENRICO);
    await expect(
      own.setEquipmentPhotos(crypto.randomUUID(), DEVICE, null, null),
    ).rejects.toMatchObject({ code: 'not_member' });
    const other = `${H}/equipment/q-other/${crypto.randomUUID()}.jpg`;
    await expect(own.setEquipmentPhotos(H, DEVICE, other, null)).rejects.toMatchObject({
      code: '23514',
    });
    await expect(own.setEquipmentPhotos(H, 'q-missing', null, null)).rejects.toMatchObject({
      code: 'row_not_found',
    });
  });
});
