// The Routen of a training (spec 0144, REQ-001, Entscheidungen 1 and 3 to 6): Boulder or
// Kletterrouten with grade, colour, name, attempts and result. The limits are the database's
// (private.workout_routes_valid in supabase/migrations/…_workouts_routes.sql), so a list this schema
// takes is not refused for its shape. Only zod here: workouts.ts imports this at load time.
import { z } from 'zod';

export const ROUTES_MAX = 100;
export const ROUTE_NAME_MAX = 40;
/** Spec 0161, Entscheidung 4: the one-line Notiz of a route. */
export const ROUTE_NOTE_MAX = 120;
export const ROUTE_ATTEMPTS_MAX = 999;
/** The list as the database measures it (UTF-8 bytes of its jsonb text). */
export const ROUTES_MAX_BYTES = 32_768;

/** Fb and French („6A+“, „6a+“), UIAA („7-“, „11+“), bare digits („5“) (Entscheidung 3). */
export const GRADE_PATTERN = /^(1[0-2]|[1-9])([a-cA-C]\+?|[+-])?$/;
/** Keys of colours and results; unknown keys of newer versions are kept (Entscheidungen 4, 5). */
export const ROUTE_KEY_PATTERN = /^[a-z_]{1,20}$/;

/** Hold colours of a gym (Entscheidung 4); their values for light and dark are in packages/ui. */
export const ROUTE_COLORS = [
  { key: 'yellow', label: 'Gelb' },
  { key: 'green', label: 'Grün' },
  { key: 'blue', label: 'Blau' },
  { key: 'red', label: 'Rot' },
  { key: 'black', label: 'Schwarz' },
  { key: 'white', label: 'Weiß' },
  { key: 'purple', label: 'Lila' },
  { key: 'orange', label: 'Orange' },
  { key: 'pink', label: 'Pink' },
  { key: 'grey', label: 'Grau' },
] as const;
export type RouteColor = (typeof ROUTE_COLORS)[number]['key'];

/** Results; without one a route is open (Entscheidung 5). */
export const ROUTE_RESULTS = [
  { key: 'flash', label: 'Flash' },
  { key: 'top', label: 'Top' },
  { key: 'project', label: 'Projekt' },
  { key: 'fail', label: 'Nicht geschafft' },
] as const;
export type RouteResult = (typeof ROUTE_RESULTS)[number]['key'];

// The Notiz rule of the database (control and invisible or direction-changing characters), here
// without the line break: a name is one line.
export const NOT_IN_LINE =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

const ROUTE_KEYS = ['id', 'grade', 'color', 'name', 'note', 'attempts', 'result'];

/** Fields of newer versions keep only scalar values, as the database allows (spec 0132, 12). */
const scalarExtras = (value: Record<string, unknown>): boolean =>
  Object.entries(value).every(
    ([key, item]) => ROUTE_KEYS.includes(key) || item === null || typeof item !== 'object',
  );

export const WorkoutRouteSchema = z
  .looseObject({
    id: z.uuid(),
    grade: z.string().regex(GRADE_PATTERN).optional(),
    color: z.string().regex(ROUTE_KEY_PATTERN).optional(),
    name: z
      .string()
      // Not blank as Postgres' btrim sees it, 1 to 40 characters (code points), one line.
      .refine(
        (name) =>
          /[^ ]/.test(name) && [...name].length <= ROUTE_NAME_MAX && !NOT_IN_LINE.test(name),
      )
      .optional(),
    /** Spec 0161, REQ-004: one line, 1 to 120 characters. */
    note: z
      .string()
      .refine(
        (note) =>
          /[^ ]/.test(note) && [...note].length <= ROUTE_NOTE_MAX && !NOT_IN_LINE.test(note),
      )
      .optional(),
    attempts: z.int().min(0).max(ROUTE_ATTEMPTS_MAX),
    result: z.string().regex(ROUTE_KEY_PATTERN).optional(),
  })
  .refine(scalarExtras);

export type WorkoutRoute = z.infer<typeof WorkoutRouteSchema>;
