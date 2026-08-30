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

export interface PanelState {
  id: string;
  label: string;
  roleId: string | null;
  roundId: string | null;
  status: 'idle' | 'busy';
  currentStudentId: string | null;
  active: boolean;
}

export interface DriveState {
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
  panelJoinedAt?: string | null;
  holdReason: string | null;
  pendingDecisionByInterviewer?: { name: string } | null;
  updatedAt?: string;
  driveSummaries?: { driveId: string, content: string }[];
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
      logout: () => set({ auth: { token: null, role: null } }),

      driveState: null,
      setDriveState: (state) => set({ driveState: state }),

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
