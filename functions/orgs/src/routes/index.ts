/**
 * Organization route handlers.
 */

import type { HttpRoute } from '../../../lib/pipeline.js';
import {
  handleAddOrgAdmin,
  handleAnnounce,
  handleCreateOrg,
  handleGetOrg,
  handleInviteTeam,
  handleListOrgs,
  handleOrgDashboard,
  handleRemoveOrgAdmin,
  handleUpdateOrg,
} from './orgs.js';
import {
  handleAcceptOrgInvite,
  handleDeclineOrgInvite,
  handleRemoveOrgTeam,
  handleTeamOrgStatus,
} from './teams.js';
import {
  handleCreateWaiverTemplate,
  handleDeleteWaiverTemplate,
  handleListWaiverTemplates,
  handleUpdateWaiverTemplate,
} from './waiver-templates.js';
import {
  handleListPracticeLibrary,
  handlePublishPracticePlan,
  handleRemovePracticeLibraryEntry,
} from './practice-library.js';

export {
  handleListPracticeLibrary,
  handlePublishPracticePlan,
  handleRemovePracticeLibraryEntry,
  handleCreateWaiverTemplate,
  handleDeleteWaiverTemplate,
  handleListWaiverTemplates,
  handleUpdateWaiverTemplate,
  handleAcceptOrgInvite,
  handleAddOrgAdmin,
  handleAnnounce,
  handleCreateOrg,
  handleDeclineOrgInvite,
  handleGetOrg,
  handleInviteTeam,
  handleListOrgs,
  handleOrgDashboard,
  handleRemoveOrgAdmin,
  handleRemoveOrgTeam,
  handleTeamOrgStatus,
  handleUpdateOrg,
};

/** Every organization HTTP route, matched by method and path. */
export const httpRoutes: readonly HttpRoute[] = [
  handleListOrgs,
  handleCreateOrg,
  handleTeamOrgStatus,
  handleGetOrg,
  handleOrgDashboard,
  handleUpdateOrg,
  handleAddOrgAdmin,
  handleRemoveOrgAdmin,
  handleInviteTeam,
  handleRemoveOrgTeam,
  handleAcceptOrgInvite,
  handleDeclineOrgInvite,
  handleAnnounce,
  handleListWaiverTemplates,
  handleCreateWaiverTemplate,
  handleUpdateWaiverTemplate,
  handleDeleteWaiverTemplate,
  handleListPracticeLibrary,
  handlePublishPracticePlan,
  handleRemovePracticeLibraryEntry,
];
