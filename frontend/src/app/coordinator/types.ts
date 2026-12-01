export interface EligibilityRecord {
  roleId: string;
  roundId: string | null;
}

export interface RoleRecord {
  id: string;
  driveId?: string;
  name: string;
}

export interface RoundRecord {
  id: string;
  driveId?: string;
  roleId?: string;
  roundNumber: number;
  name: string;
  isFinal: boolean;
}

export interface PanelRecord {
  id: string;
  driveId?: string;
  label: string;
  roleId?: string | null;
  roundId: string | null;
  interviewerId?: string | null;
  active?: boolean;
  status?: string;
  currentStudentId?: string | null;
  interviewer?: { id: string; name: string; company: string } | null;
  round?: { id: string; name: string; roundNumber: number; isFinal: boolean } | null;
  role?: { id: string; name: string } | null;
}

export interface InterviewerRecord {
  id: string;
  name: string;
  company: string;
  eligibilities?: EligibilityRecord[];
}

export interface StudentSummaryRecord {
  id: string;
  rollNo: string;
  name: string;
  email?: string | null;
  supersetId?: string | null;
  status: string;
  oaStatus?: string;
  roleId: string;
  currentRoundId: string;
  currentPanelId: string | null;
}

export interface DriveStats {
  roles: number;
  rounds: number;
  panels: number;
  interviewers: number;
  students: number;
  shortlisted?: number;
}

export interface InitialDriveData {
  id: string;
  name?: string | null;
  date?: string;
  driveStatus: string;
  _count?: DriveStats;
  roles?: RoleRecord[];
  rounds?: RoundRecord[];
  panels?: PanelRecord[];
  interviewers?: InterviewerRecord[];
  students?: StudentSummaryRecord[];
}
