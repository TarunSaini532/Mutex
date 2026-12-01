import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface AuthState {
  token: string | null;
  role: 'spc' | 'coordinator' | 'student' | 'readonly' | 'interviewer' | null;
  studentId?: string;
  panelId?: string;
  interviewerId?: string;
}

export interface DriveMetaSummary {
  id: string;
  name: string | null;
  date: string;
  driveStatus: 'setup' | 'live' | 'ended';
  roleCount?: number;
  panelCount?: number;
}

export interface RoundSummary {
  id: string;
  roleId: string;
  roundNumber: number;
  name: string;
  isFinal: boolean;
}

export interface QueueStatSummary {
  roleId: string;
  roundId: string;
  waitingCount: number;
  inProgressCount: number;
  onHoldCount: number;
  shortlistedCount: number;
  rejectedCount: number;
  absentCount: number;
}

export interface PanelState {
  id: string;
  driveId?: string;
  label: string;
  roleId: string | null;
  roundId: string | null;
  status: 'idle' | 'busy' | 'paused';
  currentStudentId: string | null;
  active: boolean;
  role?: { id: string; name: string } | null;
  round?: RoundSummary | null;
  interviewer?: { id: string; name: string; company: string } | null;
}

export interface DriveState {
  drive?: DriveMetaSummary | null;
  drives?: DriveMetaSummary[];
  roles?: Array<{ id: string; name: string }>;
  rounds?: RoundSummary[];
  queueStats?: QueueStatSummary[];
  panels: PanelState[];
  students?: StudentState[];
}

export interface StudentState {
  id: string;
  rollNo: string;
  name: string;
  status: string;
  oaStatus: string;
  currentRoundId: string;
  currentPanelId: string | null;
  roleId?: string;
  role?: {
    id: string;
    name: string;
    drive?: { id: string; name: string | null; date: string; driveStatus: string };
  };
  currentRound?: { id: string; name: string; roundNumber: number };
  currentPanel?: { id: string; label: string } | null;
  panelJoinedAt?: string | null;
  holdReason: string | null;
  pendingDecisionByInterviewer?: { name: string } | null;
  updatedAt?: string;
  driveSummaries?: { driveId: string; content: string }[];
}

interface AppStore {
  // Connection
  connectionState: ConnectionState;
  setConnectionState: (state: ConnectionState) => void;

  // Auth
  auth: AuthState;
  setAuth: (auth: Partial<AuthState>) => void;
  logout: () => void;

  // Drive/Student State
  driveState: DriveState | null;
  setDriveState: (state: DriveState) => void;

  selectedDisplayDriveId: string | null;
  setSelectedDisplayDriveId: (driveId: string | null) => void;

  studentState: StudentState | null;
  setStudentState: (state: StudentState) => void;

  // Hydration state
  _hasHydrated: boolean;
  setHasHydrated: (state: boolean) => void;
}

export const useAppStore = create<AppStore>()(
  persist(
    (set) => ({
      connectionState: 'disconnected',
      setConnectionState: (state) => set({ connectionState: state }),

      auth: {
        token: null,
        role: null,
      },
      setAuth: (newAuth) => set((state) => ({ auth: { ...state.auth, ...newAuth } })),
      logout: () => set({ auth: { token: null, role: null }, driveState: null, studentState: null }),

      driveState: null,
      setDriveState: (state) => set({ driveState: state }),

      selectedDisplayDriveId: null,
      setSelectedDisplayDriveId: (driveId) => set({ selectedDisplayDriveId: driveId }),

      studentState: null,
      setStudentState: (state) => set({ studentState: state }),

      _hasHydrated: false,
      setHasHydrated: (state) => set({ _hasHydrated: state }),
    }),
    {
      name: 'mutex-auth-storage',
      partialize: (state) => ({ auth: state.auth }), // Only persist auth
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
