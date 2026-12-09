/**
 * Generate plain TypeScript types and consts for `@gameplan/types` from
 * `@gameplan/schemas` Zod schemas.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'json-schema-to-typescript';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import * as Schemas from '../src/index.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(
  scriptDir,
  '../../types/src/generated/schema-types.ts',
);

/** Runtime consts copied into the generated client types package. */
const CONST_EXPORTS = [
  'ACCOUNT_KINDS',
  'CHAT_KINDS',
  'DEVICE_PLATFORMS',
  'DUE_STATUSES',
  'EVENT_TYPES',
  'FIXTURE_STATUSES',
  'GAME_SIDES',
  'RSVP_STATUSES',
  'TEAM_ROLES',
  'TEAM_PERMISSIONS',
  'DEFAULT_ROLE_PERMISSIONS',
  'MAX_UPLOAD_BYTES',
  'MAX_ALBUM_VIDEO_BYTES',
  'UPLOAD_IMAGE_TYPES',
  'UPLOAD_VIDEO_TYPES',
  'ALBUM_ITEM_KINDS',
  'CHARGE_CURRENCIES',
  'MANUAL_DUE_STATUSES',
  'MIN_CHARGE_CENTS',
  'MAX_CHARGE_CENTS',
  'MAX_CHARGE_MEMBERS',
  'PAYMENT_RETURN_TARGETS',
  'PLAN_TIERS',
  'PLAN_STATUSES',
  'BILLING_INTERVALS',
  'BILLING_RETURN_TARGETS',
  'REMINDER_EVENING_HOURS',
  'REMINDER_LEAD_MINUTES',
  'DEFAULT_EVENING_HOUR',
  'DEFAULT_LEAD_MINUTES',
  'MAX_EMERGENCY_CONTACTS',
  'MAX_SIGNUP_SLOTS',
  'MAX_SIGNUP_CAPACITY',
  'MAX_POLL_OPTIONS',
  'ORG_INCLUDED_TEAMS',
  'MAX_ORG_TEAMS',
  'MAX_ORG_ADMINS',
  'WAIVER_SIGNATURE_METHODS',
  'WAIVER_SIGNER_RELATIONSHIPS',
  'WAIVER_MEMBER_STATUSES',
  'MAX_WAIVER_BODY_CHARS',
  'MAX_TEAM_WAIVERS',
  'MAX_ORG_WAIVER_TEMPLATES',
  'MAX_PRACTICE_PLAN_TITLE_CHARS',
  'MAX_PRACTICE_PLAN_NOTES_CHARS',
  'MAX_PRACTICE_PLAN_MINUTES',
  'MAX_PRACTICE_ATTACHMENT_BYTES',
  'PRACTICE_ATTACHMENT_CONTENT_TYPES',
] as const;

/** Convert `loginBodySchema` → `LoginBody`. */
const schemaExportToTypeName = (exportName: string): string => {
  const base = exportName.replace(/Schema$/u, '');
  return `${base.charAt(0).toUpperCase()}${base.slice(1)}`;
};

/** Prefer `export type` aliases over interfaces for generated wire types. */
const interfaceToTypeAlias = (source: string): string =>
  source.replace(/^export interface (\w+) /gmu, 'export type $1 = ');

/** Serialize a const value as TypeScript with `as const` for arrays. */
const formatConst = (name: string, value: unknown): string => {
  if (typeof value === 'number') {
    return `export const ${name} = ${value};`;
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => JSON.stringify(item)).join(', ');
    return `export const ${name} = [${items}] as const;`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).map(
      ([key, entryValue]) => {
        if (Array.isArray(entryValue)) {
          const items = entryValue.map((item) => JSON.stringify(item)).join(', ');
          return `  ${key}: [${items}]`;
        }
        return `  ${key}: ${JSON.stringify(entryValue)}`;
      },
    );
    return `export const ${name} = {\n${entries.join(',\n')},\n} as const;`;
  }
  return `export const ${name} = ${JSON.stringify(value)} as const;`;
};

/** True when the export is a Zod schema named `*Schema`. */
const isZodSchemaExport = (
  entry: [string, unknown],
): entry is [string, z.ZodTypeAny] =>
  entry[0].endsWith('Schema') && entry[1] instanceof z.ZodType;

const schemaEntries = (Object.entries(Schemas) as [string, unknown][])
  .filter(isZodSchemaExport)
  .sort(([a], [b]) => a.localeCompare(b));

const typeChunks: string[] = [];

for (const [exportName, schema] of schemaEntries) {
  const typeName = schemaExportToTypeName(exportName);
  // Omit `name` so zod-to-json-schema does not wrap the schema in `$ref` +
  // `definitions` (that pair makes json-schema-to-typescript emit `Foo` and `Foo1`).
  const { $schema: _schema, ...jsonSchema } = zodToJsonSchema(schema, {
    $refStrategy: 'none',
  }) as Record<string, unknown>;
  const compiled = await compile(jsonSchema, typeName, {
    bannerComment: '',
    additionalProperties: false,
    // Keep bounded arrays as `T[]` (a non-empty one as `[T, ...T[]]`). A union
    // of every allowed length makes callers cast; the API still enforces the limit.
    maxItems: -1,
    unreachableDefinitions: true,
    style: {
      singleQuote: true,
      semi: true,
    },
  });
  typeChunks.push(interfaceToTypeAlias(compiled.trim()));
}

const constChunks = CONST_EXPORTS.map((name) => {
  const value = (Schemas as Record<string, unknown>)[name];
  if (value === undefined) {
    throw new Error(`Missing schema const export: ${name}`);
  }
  return formatConst(name, value);
});

const banner = `/**
 * AUTO-GENERATED FILE — do not edit.
 *
 * Source: \`@gameplan/schemas\`
 * Generate: \`npm run generate:types\`
 */
`;

const body = `${banner}
${typeChunks.join('\n\n')}

${constChunks.join('\n\n')}
`;

mkdirSync(path.dirname(outPath), { recursive: true });
writeFileSync(outPath, `${body.trim()}\n`, 'utf8');
console.log(`Wrote ${path.relative(process.cwd(), outPath)}`);
