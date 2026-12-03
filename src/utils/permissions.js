// src/utils/permissions.js
import { USER_ROLES } from "../config/constants";

export const getPermissions = (user) => {
  const role = user?.role || USER_ROLES.VOLUNTEER;
  const isSuper = role === USER_ROLES.SUPERADMIN;
  const isClubAdmin = role === USER_ROLES.CLUB_ADMIN;
  const isScorer = role === USER_ROLES.SCORER;

  return {
    // Nav menu & Page Route permissions (Events)
    canViewDashboard: isSuper || role === USER_ROLES.FINANCE_ADMIN,
    canManageUsers: isSuper,
    canManageEvents: isSuper,
    canManageFinance: isSuper || role === USER_ROLES.FINANCE_ADMIN,
    canViewRegistrations: true,

    // Action rights inside Registration module (Events)
    canEditPayment:
      isSuper ||
      role === USER_ROLES.FINANCE_ADMIN ||
      role === USER_ROLES.DESK_ADMIN,
    canCheckInAttendance: true,
    canExportData: isSuper || role === USER_ROLES.FINANCE_ADMIN,
    canDeleteRegistration: isSuper,

    // Club & Scoring rights
    isSuperAdmin: isSuper,
    isClubAdmin,
    isScorer,
    assignedClubId: user?.clubId || "",
    assignedTournaments: Array.isArray(user?.assignedTournaments)
      ? user.assignedTournaments
      : [],
    canRegisterClub: isSuper,
    canAssignClubAdmin: isSuper,
    canAssignScorer: isSuper || isClubAdmin,
    canManageClubTournaments: isSuper || isClubAdmin,
    canManageClubTeams: isSuper || isClubAdmin,
    canManageClubPlayers: isSuper || isClubAdmin,
    canCreateMatch: isSuper || isClubAdmin || isScorer,
    canScoreMatch: isSuper || isClubAdmin || isScorer
  };
};