/**
 * Practice plan rules the app shares with the server: whether one more plan
 * fits, and which error text a failed write or upload shows.
 */

import { underLimit } from '@gameplan/rules';
import type { ImageUploadFailure } from './media';

/** Error codes from the API for practice plan writes, mapped to message keys. */
export const PRACTICE_PLAN_ERRORS = {
  plan_limit_reached: 'errors.practicePlans.limit',
  plan_required: 'errors.practicePlans.needsClubPlan',
  practice_plan_not_found: 'errors.practicePlans.notFound',
  library_entry_not_found: 'errors.practicePlans.entryNotFound',
  library_full: 'errors.practicePlans.libraryFull',
  team_not_in_organization: 'errors.practicePlans.notInClub',
  forbidden: 'errors.common.forbidden',
} as const;

/** Why a file could not be attached, mapped to message keys. */
export const PRACTICE_FILE_ERRORS: Readonly<Record<ImageUploadFailure, string>> = {
  bad_type: 'errors.practicePlans.fileType',
  too_large: 'errors.practicePlans.fileTooLarge',
  upload_failed: 'errors.practicePlans.uploadFailed',
};

/** File extensions for the types a plan may carry, for pickers that report no type. */
const TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/**
 * The content type of a picked file.
 *
 * Some Android document providers leave the type out, so the extension decides then.
 * The API checks the stored file's real type again.
 *
 * @param fileName - The file's name as the picker reports it.
 * @param mimeType - The type the picker reports, if any.
 * @returns The type, or an empty string when neither says.
 */
export const practiceFileType = (fileName: string, mimeType: string | null | undefined): string => {
  if (mimeType !== undefined && mimeType !== null && mimeType.length > 0) return mimeType.toLowerCase();
  const extension = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase() : '';
  return TYPE_BY_EXTENSION[extension] ?? '';
};

/**
 * Whether the team may write one more plan.
 *
 * Mirrors the server check in `practice-plan-store.ts`, so the app can offer
 * the upgrade before a request fails.
 *
 * @param current - Plans the team already has.
 * @param limit - The plan's `practicePlans` limit; `undefined` means none.
 * @returns `true` when another plan fits.
 */
export const canAddPracticePlan = (current: number, limit: number | undefined): boolean => underLimit(current, limit);
