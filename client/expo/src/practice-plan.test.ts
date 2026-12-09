/**
 * Practice plan cap and error text: the upgrade shows at the same count the server refuses.
 */

import { canAddPracticePlan, PRACTICE_FILE_ERRORS, PRACTICE_PLAN_ERRORS, practiceFileType } from './practice-plan';

describe('practiceFileType', () => {
  it('trusts the type the picker reports', () => {
    expect(practiceFileType('drills', 'application/pdf')).toBe('application/pdf');
    expect(practiceFileType('board.PNG', 'IMAGE/PNG')).toBe('image/png');
  });

  it('falls back to the extension when a provider reports none', () => {
    expect(practiceFileType('Session 3.PDF', undefined)).toBe('application/pdf');
    expect(practiceFileType('board.jpg', null)).toBe('image/jpeg');
    expect(practiceFileType('notes.docx', '')).toBe('');
    expect(practiceFileType('no-extension', undefined)).toBe('');
  });
});

describe('canAddPracticePlan', () => {
  it('stops a free team at five plans', () => {
    expect(canAddPracticePlan(4, 5)).toBe(true);
    expect(canAddPracticePlan(5, 5)).toBe(false);
  });

  it('never stops a paid team', () => {
    expect(canAddPracticePlan(500, undefined)).toBe(true);
  });
});

describe('PRACTICE_PLAN_ERRORS', () => {
  it('names the limit error the upgrade card explains', () => {
    expect(PRACTICE_PLAN_ERRORS.plan_limit_reached).toBe('errors.practicePlans.limit');
  });

  it('has a sentence for every way a file upload fails', () => {
    expect(Object.keys(PRACTICE_FILE_ERRORS).sort()).toEqual(['bad_type', 'too_large', 'upload_failed']);
  });
});
